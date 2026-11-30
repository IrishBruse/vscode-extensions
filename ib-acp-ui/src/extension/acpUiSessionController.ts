import {
    commands,
    type ExtensionContext,
    env,
    RelativePattern,
    type TextDocument,
    Uri,
    type Webview,
    window,
    workspace,
} from "vscode";
import {
    contentWidthPercentSettingKey,
    readContentWidthRatioFromSettings,
} from "../acp/config/contentWidthRatioSetting";
import {
    type AcpAgentConfig,
    getAcpAgentConfigByNameMerged,
    getAcpAgentConfigsMerged,
} from "../acp/config/mergedAgents";
import { formatAgentConnectFailureMessage } from "../acp/session/agentDisconnect";
import { CompositeAcpRpcNdjsonSink } from "../acp/ports/rpcNdjsonSink";
import { AcpSessionBridge } from "../acp/session/acpSessionBridge";
import { FileAcpRpcNdjsonSink } from "../platform/node/fileRpcNdjsonSink";
import { readCachedComposerSeed } from "../acp/session/sessionConfigOptionsCache";
import { openPlanMarkdownInEditor } from "../platform/openPlanMarkdown";
import { openWorkspacePathTarget } from "../platform/openWorkspacePathTarget";
import { formatPathWithTilde } from "../platform/pathDisplay";
import { resolveUserHomeDir } from "../platform/resolveUserHomeDir";
import { resolveWorkspacePath } from "../platform/resolveWorkspacePath";
import { createDefaultAcpSessionHostRuntime } from "../platform/vscode/defaultHostRuntime";
import { resolveMarkdownThemeVariables } from "../platform/vscode/resolveMarkdownThemeVariables";
import type {
    AcpUiRecentSession,
    ExtensionToWebviewMessage,
} from "../protocol/extensionHostMessages";
import { tryParseWebviewMessage } from "../protocol/extensionHostMessages";
import { getAcpUiExtensionActivation } from "./extensionServices";
import { liveClockIntervalMs } from "../protocol/liveClock";
import { setActiveAgentName } from "./acpUiActiveAgent";
import { openOrRevealAcpUiEditor } from "./acpUiPanel";
import {
    moveAcpUiCustomEditorUri,
    setAcpUiCustomEditorTabActivity,
    setAcpUiCustomEditorTabTitle,
} from "./acpUiCustomEditorProvider";
import {
    type AcpUiSessionDocument,
    applySavedModelConfig,
    clearSessionModelConfig,
    clearSessionPermissionGrants,
    modelConfigFromSessionOptions,
    parseSessionFile,
    readSessionCache,
    readSessionDocumentAtUri,
    shouldDeferJsonlHistoryReplay,
    updateSessionHistory,
    writeSessionCache,
    writeSessionModelConfig,
    writeSessionPermissionGrants,
} from "./acpUiSessionJsonl";
import {
    clearAcpUiSessionRuntimeSessionId,
    dismissRecentSession,
    dismissedRecentUpdatedAtById,
    getAcpUiSession,
    listAcpUiSessionsForAgent,
    recentSessionIsHidden,
    persistAcpUiSessionTitleHeader,
    renameAcpUiSession,
    setAcpUiSessionAgentName,
    setAcpUiSessionRuntimeSessionId,
    setAcpUiSessionTitleInMemory,
    updateAcpUiSessionTitle,
} from "./acpUiSessionsStore";
import { sessionRpcLogUriForId } from "./sessionRpcLogPath";
import { WebviewAcpRpcNdjsonSink } from "./webviewAcpRpcNdjsonSink";
import { setAcpUiSessionConnection, clearAcpUiSessionConnection } from "./acpUiSessionConnection";
import {
    isPlaceholderSessionTitle,
    sessionTitleFromPrompt,
    shouldDeriveSessionTitleFromPrompt,
    shouldPublishSessionFileTitle,
} from "./sessionTitleFromPrompt";

const maxWorkspaceFileAutocompleteEntries = 1500;
const maxRecentSessionsInEmptyState = 8;

type SessionControllerOptions = {
    context: ExtensionContext;
    document: TextDocument;
    webview: Webview;
    refreshChatsList?: () => void;
};

/**
 * Bridges one open session editor webview to an ACP agent and the session `.acp` file.
 */
export class AcpUiSessionController {
    private readonly sessionId: string;
    private bridge: AcpSessionBridge | undefined;
    private bridgeConnectInFlight: Promise<AcpSessionBridge | undefined> | undefined;
    private bridgeConnectGeneration = 0;
    private agentConfig: AcpAgentConfig | undefined;
    private pendingModelId: string | undefined;
    private pendingConfigOption: { configId: string; value: string | boolean } | undefined;
    private agentLoadInProgress = false;
    /** When true, config messages from the agent are written into the session file. */
    private persistModelConfig = false;
    /** Title from ACP `session_info_update` or a later rename. A file save must not replace this with a placeholder. */
    private agentSessionTitle: string | undefined;
    private lastPostedSessionTitle: string | undefined;
    private liveClockTimer: ReturnType<typeof setInterval> | undefined;
    private readonly disposables: Array<{ dispose(): void }> = [];
    private readonly rpcLogFilePath: string;
    private readonly rpcFileSink: FileAcpRpcNdjsonSink;
    private readonly rpcNdjsonSink: CompositeAcpRpcNdjsonSink;

    constructor(private readonly options: SessionControllerOptions) {
        const parsed = parseSessionFile(options.document.getText());
        if (parsed.header === null) {
            throw new Error("Session file is missing a valid header.");
        }
        this.sessionId = parsed.header.id;
        this.lastPostedSessionTitle = parsed.header.title;
        this.rpcLogFilePath = sessionRpcLogUriForId(options.context, this.sessionId).fsPath;
        this.rpcFileSink = new FileAcpRpcNdjsonSink(this.rpcLogFilePath);
        this.rpcNdjsonSink = new CompositeAcpRpcNdjsonSink([
            this.rpcFileSink,
            new WebviewAcpRpcNdjsonSink((line, context) => {
                this.post({
                    type: "acpRpcLine",
                    line,
                    direction: context?.direction ?? "fromAgent",
                    ...(context?.agentName !== undefined && context.agentName.length > 0
                        ? { agentName: context.agentName }
                        : {}),
                });
            }),
        ]);
        const configs = getAcpAgentConfigsMerged();
        const named = parsed.header.agentName;
        this.agentConfig =
            named !== undefined ? (getAcpAgentConfigByNameMerged(named) ?? configs[0]) : configs[0];
    }

    private get documentUri(): Uri {
        return getAcpUiSession(this.sessionId)?.uri ?? this.options.document.uri;
    }

    activate(): void {
        this.disposables.push(
            this.options.webview.onDidReceiveMessage((message: unknown) => {
                void this.handleWebviewMessage(message);
            }),
        );
        this.disposables.push(
            workspace.onDidChangeTextDocument((event) => {
                if (event.document.uri.toString() !== this.documentUri.toString()) {
                    return;
                }
                const title = parseSessionFile(event.document.getText()).header?.title;
                if (title === undefined) {
                    return;
                }
                const displayed = this.agentSessionTitle ?? this.lastPostedSessionTitle ?? "";
                if (!shouldPublishSessionFileTitle(displayed, title)) {
                    return;
                }
                this.publishSessionTitle(title);
            }),
        );
        this.disposables.push(
            window.onDidChangeActiveColorTheme(() => {
                void this.postMarkdownThemeVariables();
            }),
        );
        this.disposables.push(
            workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration(contentWidthPercentSettingKey)) {
                    this.postContentWidthRatio();
                }
                if (
                    event.affectsConfiguration("workbench.colorTheme") ||
                    event.affectsConfiguration("editor.tokenColorCustomizations") ||
                    event.affectsConfiguration("editor.fontSize") ||
                    event.affectsConfiguration("markdown.preview.fontSize") ||
                    event.affectsConfiguration("markdown.preview.lineHeight")
                ) {
                    void this.postMarkdownThemeVariables();
                }
            }),
        );
    }

    dispose(): void {
        this.stopLiveClock();
        this.disposeBridge();
        this.rpcFileSink.dispose();
        clearAcpUiSessionConnection(this.sessionId);
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
        this.disposables.length = 0;
    }

    /** Switches the webview transcript panel to chat, debug, or ACP protocol view. */
    focusTraceView(view: "chat" | "debug" | "acp"): void {
        this.post({ type: "focusTraceView", view });
    }

    async sendBootstrapMessages(header: AcpUiSessionDocument): Promise<void> {
        if (shouldDeferJsonlHistoryReplay(header)) {
            this.agentLoadInProgress = true;
            this.post({ type: "sessionHistoryLoading", loading: true });
        }
        const initPayload = await this.buildInitPayload(header);
        this.post({ type: "init", ...initPayload });
        void this.postMarkdownThemeVariables();
        this.postSessionConfigSeedOrLoading();
        void this.ensureBridgeConnected();
    }

    private async postMarkdownThemeVariables(): Promise<void> {
        const variables = await resolveMarkdownThemeVariables();
        if (Object.keys(variables).length === 0) {
            return;
        }
        this.post({ type: "vscodeThemeVariables", variables });
    }

    private postSessionConfigSeedOrLoading(): void {
        if (this.agentConfig === undefined) {
            return;
        }
        const saved = parseSessionFile(this.options.document.getText()).header?.modelConfig;
        const seed = readCachedComposerSeed(this.agentConfig.name);
        if (seed.configOptions !== null) {
            this.post({
                type: "sessionConfigOptions",
                options:
                    saved !== undefined
                        ? applySavedModelConfig(seed.configOptions, saved)
                        : seed.configOptions,
            });
            return;
        }
        if (seed.modelSelection !== null) {
            this.post({
                type: "sessionModels",
                ...seed.modelSelection,
                ...(saved?.modelId !== undefined ? { currentModelId: saved.modelId } : {}),
            });
            return;
        }
        this.post({ type: "sessionConfigOptionsLoading" });
    }

    private recentSessionsForAgent(
        agentName: string | undefined,
        excludeSessionId: string,
    ): AcpUiRecentSession[] {
        if (agentName === undefined) {
            return [];
        }
        const dismissed = dismissedRecentUpdatedAtById();
        return listAcpUiSessionsForAgent(agentName)
            .filter(
                (row) =>
                    row.id !== excludeSessionId &&
                    !recentSessionIsHidden(row.updatedAt, dismissed[row.id]),
            )
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, maxRecentSessionsInEmptyState)
            .map((row) => ({ id: row.id, title: row.title, updatedAt: row.updatedAt }));
    }

    private async switchSessionAgent(agentName: string): Promise<void> {
        if (this.agentConfig?.name === agentName) {
            return;
        }
        const next = getAcpAgentConfigByNameMerged(agentName);
        if (next === undefined) {
            this.post({
                type: "error",
                message: `Unknown ACP agent: ${agentName}`,
            });
            return;
        }
        this.agentConfig = next;
        this.disposeBridge();
        this.persistModelConfig = false;
        this.pendingModelId = undefined;
        this.pendingConfigOption = undefined;
        await clearSessionModelConfig(this.documentUri);
        await clearSessionPermissionGrants(this.documentUri);
        const current = getAcpUiSession(this.sessionId);
        const oldUri = current?.uri;
        if (current !== undefined && isPlaceholderSessionTitle(current.title)) {
            const nextTitle = `New ${next.name} chat`;
            const renamed = await renameAcpUiSession(this.sessionId, nextTitle);
            if (renamed) {
                const renamedRecord = getAcpUiSession(this.sessionId);
                if (renamedRecord !== undefined && oldUri !== undefined) {
                    moveAcpUiCustomEditorUri(oldUri, renamedRecord.uri);
                    this.publishSessionTitle(nextTitle);
                }
            }
        }
        await setAcpUiSessionAgentName(this.sessionId, next.name);
        void setActiveAgentName(next.name);
        this.options.refreshChatsList?.();
        this.post({
            type: "recentSessions",
            sessions: this.recentSessionsForAgent(next.name, this.sessionId),
        });
        this.postSessionConfigSeedOrLoading();
        void this.ensureBridgeConnected();
    }

    private async buildInitPayload(
        header: AcpUiSessionDocument,
    ): Promise<Omit<Extract<ExtensionToWebviewMessage, { type: "init" }>, "type">> {
        const { context, webview: _webview } = this.options;
        const pkg = context.extension.packageJSON as { version?: string };
        const versionRaw = pkg.version;
        const agentVersionLabel =
            typeof versionRaw === "string" && versionRaw.length > 0 ? `v${versionRaw}` : undefined;
        const folder = workspace.workspaceFolders?.[0];
        const workspaceLabel =
            folder !== undefined
                ? formatPathWithTilde(folder.uri.fsPath, resolveUserHomeDir())
                : undefined;
        const configs = getAcpAgentConfigsMerged();
        const defaultAgent = this.agentConfig ?? configs[0];
        const workspaceFiles = await workspaceFilesForAutocomplete();
        const cachedSeed =
            defaultAgent !== undefined
                ? readCachedComposerSeed(defaultAgent.name)
                : { configOptions: null, modelSelection: null };
        const seededConfigOptions =
            cachedSeed.configOptions !== null && header.modelConfig !== undefined
                ? applySavedModelConfig(cachedSeed.configOptions, header.modelConfig)
                : cachedSeed.configOptions;
        const seededModelSelection =
            cachedSeed.modelSelection !== null && header.modelConfig?.modelId !== undefined
                ? { ...cachedSeed.modelSelection, currentModelId: header.modelConfig.modelId }
                : cachedSeed.modelSelection;
        const vscodeThemeVariables = await resolveMarkdownThemeVariables();
        const visibleTrace = await readSessionCache(this.documentUri);
        return {
            sessionId: header.id,
            title: header.title,
            ...(shouldDeferJsonlHistoryReplay(header) ? { sessionHistoryLoading: true } : {}),
            ...(visibleTrace.length > 0 ? { visibleTrace } : {}),
            ...(header.thoughtDurations !== undefined && header.thoughtDurations.length > 0
                ? { thoughtDurations: header.thoughtDurations }
                : {}),
            ...(header.bashDurations !== undefined && header.bashDurations.length > 0
                ? { bashDurations: header.bashDurations }
                : {}),
            ...(Object.keys(vscodeThemeVariables).length > 0 ? { vscodeThemeVariables } : {}),
            workspaceLabel,
            ...(folder !== undefined ? { workspaceRoot: folder.uri.fsPath } : {}),
            homeDir: resolveUserHomeDir(),
            agentVersionLabel,
            acpAgentName: defaultAgent?.name,
            providers: configs.map((config) => config.name),
            recentSessions: this.recentSessionsForAgent(defaultAgent?.name, header.id),
            lockSessionAgent: true,
            ...(workspaceFiles !== undefined ? { workspaceFiles } : {}),
            ...(header.history.length > 0 ? { history: header.history } : {}),
            ...(seededConfigOptions !== null
                ? { sessionConfigOptionsSeed: seededConfigOptions }
                : {}),
            ...(seededModelSelection !== null ? { sessionModels: seededModelSelection } : {}),
            contentWidthRatio: readContentWidthRatioFromSettings(),
            acpRpcLogPath: this.rpcLogFilePath,
        };
    }

    private postContentWidthRatio(): void {
        this.post({
            type: "contentWidthRatio",
            ratio: readContentWidthRatioFromSettings(),
        });
    }

    private startLiveClock(): void {
        if (this.liveClockTimer !== undefined) {
            return;
        }
        this.liveClockTimer = setInterval(() => {
            this.post({ type: "clock", nowMs: Date.now() });
        }, liveClockIntervalMs);
    }

    private stopLiveClock(): void {
        if (this.liveClockTimer === undefined) {
            return;
        }
        clearInterval(this.liveClockTimer);
        this.liveClockTimer = undefined;
    }

    private post(message: ExtensionToWebviewMessage): void {
        void this.options.webview.postMessage(message);
        if (!this.persistModelConfig) {
            return;
        }
        if (message.type === "sessionConfigOptions") {
            const config = modelConfigFromSessionOptions(message.options);
            if (config !== undefined) {
                void writeSessionModelConfig(this.documentUri, config);
            }
            return;
        }
        if (message.type === "sessionModels") {
            void writeSessionModelConfig(this.documentUri, {
                modelId: message.currentModelId,
                options: [],
            });
        }
    }

    /** Keeps the editor tab and composer on the title stored in the `.acp` file. */
    private publishSessionTitle(title: string): void {
        const nextTitle = title.trim();
        if (nextTitle.length === 0) {
            return;
        }
        setAcpUiCustomEditorTabTitle(this.documentUri, nextTitle);
        if (nextTitle === this.lastPostedSessionTitle) {
            return;
        }
        this.lastPostedSessionTitle = nextTitle;
        this.post({ type: "sessionTitle", title: nextTitle });
    }

    /** Sets the chat title from the first prompt when the agent omits `session_info_update`. */
    private async maybeTitleFromFirstPrompt(body: string): Promise<void> {
        const current = getAcpUiSession(this.sessionId);
        if (
            current === undefined ||
            !shouldDeriveSessionTitleFromPrompt(current.title, this.agentConfig)
        ) {
            return;
        }
        const nextTitle = sessionTitleFromPrompt(body);
        if (nextTitle.length === 0) {
            return;
        }
        this.agentSessionTitle = nextTitle;
        const updated = await updateAcpUiSessionTitle(this.sessionId, nextTitle);
        if (updated) {
            this.publishSessionTitle(nextTitle);
            this.options.refreshChatsList?.();
        }
    }

    /** Writes the ACP `session_info_update` title into the open `.acp` file. */
    private async applySessionInfoUpdate(update: { title?: string | null }): Promise<void> {
        const title = update.title;
        if (typeof title !== "string") {
            return;
        }
        const nextTitle = title.trim();
        if (nextTitle.length === 0 || isPlaceholderSessionTitle(nextTitle)) {
            return;
        }
        this.agentSessionTitle = nextTitle;
        const previous = getAcpUiSession(this.sessionId)?.title;
        setAcpUiSessionTitleInMemory(this.sessionId, nextTitle);
        this.publishSessionTitle(nextTitle);
        const saved = await persistAcpUiSessionTitleHeader(this.sessionId);
        if (saved && previous !== nextTitle) {
            this.options.refreshChatsList?.();
        }
    }

    private disposeBridge(): void {
        this.bridgeConnectGeneration += 1;
        this.bridgeConnectInFlight = undefined;
        if (this.bridge !== undefined) {
            this.bridge.dispose();
            this.bridge = undefined;
        }
    }

    private async ensureBridgeConnected(): Promise<AcpSessionBridge | undefined> {
        if (this.bridge !== undefined) {
            if (this.bridge.isAgentAlive()) {
                return this.bridge;
            }
            this.disposeBridge();
        }
        if (this.bridgeConnectInFlight !== undefined) {
            const inFlight = this.bridgeConnectInFlight;
            const result = await inFlight;
            if (this.bridge !== undefined) {
                return this.bridge;
            }
            if (this.bridgeConnectInFlight === inFlight) {
                return result;
            }
            return this.ensureBridgeConnected();
        }
        const generation = this.bridgeConnectGeneration;
        const connectPromise = this.connectBridge(generation);
        this.bridgeConnectInFlight = connectPromise;
        try {
            const result = await connectPromise;
            if (generation !== this.bridgeConnectGeneration) {
                return undefined;
            }
            return result;
        } finally {
            if (this.bridgeConnectInFlight === connectPromise) {
                this.bridgeConnectInFlight = undefined;
            }
        }
    }

    private releaseDeadBridge(): void {
        if (this.bridge !== undefined) {
            this.bridge.dispose();
            this.bridge = undefined;
        }
        this.bridgeConnectGeneration += 1;
        this.options.refreshChatsList?.();
    }

    private async connectBridge(generation: number): Promise<AcpSessionBridge | undefined> {
        setAcpUiSessionConnection(this.sessionId, "connecting");
        this.options.refreshChatsList?.();
        const config = this.agentConfig ?? getAcpAgentConfigsMerged()[0];
        if (config === undefined) {
            const message =
                "No ACP agents configured. Browse the Agent Registry or add a manual ib-acp-ui.agents override.";
            setAcpUiSessionConnection(this.sessionId, "disconnected", message);
            this.post({
                type: "error",
                message,
                disconnected: true,
            });
            this.options.refreshChatsList?.();
            return undefined;
        }
        const host = createDefaultAcpSessionHostRuntime(this.rpcNdjsonSink);
        const header =
            (await readSessionDocumentAtUri(this.documentUri)) ??
            parseSessionFile(this.options.document.getText()).header;
        const bridge = new AcpSessionBridge(config, (msg) => this.post(msg), host, {
            onSessionInfoUpdate: (update) => {
                void this.applySessionInfoUpdate(update);
            },
            onResumeSession: () => this.beginAgentHistoryLoad(),
            onAgentDisconnected: (message) => {
                setAcpUiSessionConnection(this.sessionId, "disconnected", message);
                this.releaseDeadBridge();
            },
            initialPermissionGrants: header?.permissionGrants,
            onPermissionGrantsChanged: (grants) => {
                void writeSessionPermissionGrants(this.documentUri, grants);
            },
        });
        const userModelPick = this.pendingModelId;
        this.pendingModelId = undefined;
        const pendingConfig = this.pendingConfigOption;
        this.pendingConfigOption = undefined;
        const savedModelConfig = header?.modelConfig;
        const preferred = userModelPick ?? savedModelConfig?.modelId;
        const runtimeSessionId = header?.runtimeSessionId?.trim();
        this.persistModelConfig = savedModelConfig === undefined;
        try {
            await bridge.connect({
                preferredModelId: preferred,
                ...(runtimeSessionId !== undefined && runtimeSessionId.length > 0
                    ? { runtimeSessionId }
                    : {}),
            });
            if (generation !== this.bridgeConnectGeneration) {
                bridge.dispose();
                return undefined;
            }
            this.bridge = bridge;
            setAcpUiSessionConnection(this.sessionId, "connected");
            this.post({ type: "agentConnection", connected: true });
            this.options.refreshChatsList?.();
            if (savedModelConfig !== undefined) {
                this.persistModelConfig = true;
                for (const option of savedModelConfig.options) {
                    if (pendingConfig !== undefined && pendingConfig.configId === option.configId) {
                        continue;
                    }
                    if (
                        userModelPick !== undefined &&
                        savedModelConfig.modelId !== undefined &&
                        option.value === savedModelConfig.modelId
                    ) {
                        continue;
                    }
                    try {
                        await bridge.setSessionConfigOption(option.configId, option.value);
                    } catch {
                        // A retired option stays in the file until a later successful config update.
                    }
                }
            }
            if (pendingConfig !== undefined) {
                try {
                    await bridge.setSessionConfigOption(
                        pendingConfig.configId,
                        pendingConfig.value,
                    );
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err);
                    this.post({
                        type: "error",
                        message: `Config change failed: ${msg}`,
                    });
                }
            }
            const connectedSessionId = bridge.sessionId;
            if (connectedSessionId !== null) {
                void setAcpUiSessionRuntimeSessionId(this.sessionId, connectedSessionId);
            }
            this.options.refreshChatsList?.();
            return bridge;
        } catch (err: unknown) {
            const detail = err instanceof Error ? err.message : String(err);
            const message = formatAgentConnectFailureMessage(config.name, detail);
            setAcpUiSessionConnection(this.sessionId, "disconnected", message);
            window.showErrorMessage(message);
            this.post({
                type: "error",
                message,
                disconnected: true,
            });
            bridge.dispose();
            this.bridge = undefined;
            this.options.refreshChatsList?.();
            return undefined;
        } finally {
            if (this.agentLoadInProgress) {
                this.post({ type: "sessionHistoryLoading", loading: false });
                this.agentLoadInProgress = false;
            }
        }
    }

    private beginAgentHistoryLoad(): void {
        this.agentLoadInProgress = true;
        this.post({ type: "sessionHistoryLoading", loading: true });
    }

    private async handleWebviewMessage(message: unknown): Promise<void> {
        const parsed = tryParseWebviewMessage(message);
        if (parsed === null) {
            return;
        }

        if (parsed.type === "ready") {
            const header = parseSessionFile(this.options.document.getText()).header;
            if (header !== null) {
                await this.sendBootstrapMessages(header);
            }
            return;
        }

        if (parsed.type === "openNewChat") {
            void commands.executeCommand("ib-acp-ui.openChat");
            return;
        }

        if (parsed.type === "liveClock") {
            if (parsed.active) {
                this.startLiveClock();
            } else {
                this.stopLiveClock();
            }
            return;
        }

        if (parsed.type === "webviewError") {
            const { outputChannel } = getAcpUiExtensionActivation();
            outputChannel.appendLine(`[webview ${parsed.source}] ${parsed.message}`);
            if (parsed.stack !== undefined) {
                outputChannel.appendLine(parsed.stack);
            }
            return;
        }

        if (parsed.type === "tabActivity") {
            setAcpUiCustomEditorTabActivity(this.documentUri, parsed.indicator, parsed.animate);
            return;
        }

        if (parsed.type === "setSessionAgent") {
            await this.switchSessionAgent(parsed.agentName);
            return;
        }

        if (parsed.type === "openSession") {
            await openOrRevealAcpUiEditor(this.options.context, parsed.sessionId, "");
            return;
        }

        if (parsed.type === "dismissRecentSession") {
            await dismissRecentSession(parsed.sessionId);
            this.post({
                type: "recentSessions",
                sessions: this.recentSessionsForAgent(this.agentConfig?.name, this.sessionId),
            });
            return;
        }

        if (parsed.type === "openExternalUrl") {
            await env.openExternal(Uri.parse(parsed.url));
            return;
        }

        if (parsed.type === "openWorkspacePath") {
            const workspaceRoot = workspace.workspaceFolders?.[0]?.uri.fsPath;
            const absolute = resolveWorkspacePath(parsed.path, workspaceRoot);
            const uri = Uri.file(absolute);
            try {
                await openWorkspacePathTarget(uri, parsed.target);
            } catch {
                void window.showErrorMessage(
                    `Could not open ${formatPathWithTilde(parsed.path, resolveUserHomeDir())}`,
                );
            }
            return;
        }

        if (parsed.type === "resetSession") {
            this.disposeBridge();
            this.persistModelConfig = false;
            setAcpUiSessionConnection(this.sessionId, "connecting");
            this.options.refreshChatsList?.();
            this.pendingModelId = undefined;
            this.pendingConfigOption = undefined;
            await clearSessionModelConfig(this.documentUri);
            await clearSessionPermissionGrants(this.documentUri);
            await clearAcpUiSessionRuntimeSessionId(this.sessionId);
            this.rpcFileSink.clear();
            this.post({ type: "sessionReset" });
            this.postSessionConfigSeedOrLoading();
            void this.ensureBridgeConnected();
            return;
        }

        if (parsed.type === "saveHistory") {
            void updateSessionHistory(this.documentUri, parsed.entries);
            return;
        }

        if (parsed.type === "saveVisibleTrace") {
            void writeSessionCache(
                this.documentUri,
                parsed.items,
                parsed.thoughtDurations,
                parsed.bashDurations,
            );
            return;
        }

        if (parsed.type === "send") {
            void (async () => {
                const b = await this.ensureBridgeConnected();
                if (b === undefined) {
                    return;
                }
                try {
                    await b.prompt(parsed.body, parsed.images);
                } finally {
                    await this.maybeTitleFromFirstPrompt(parsed.body);
                }
            })();
            return;
        }

        if (parsed.type === "cancel") {
            void (async () => {
                const b = await this.ensureBridgeConnected();
                await b?.cancel();
            })();
            return;
        }

        if (parsed.type === "renameSession") {
            const nextTitle = parsed.title.trim();
            if (nextTitle.length === 0) {
                this.post({
                    type: "commandFeedback",
                    message: "Usage: /rename <new-name>",
                });
                return;
            }
            const before = getAcpUiSession(this.sessionId);
            const oldUri = before?.uri;
            const renamed = await renameAcpUiSession(this.sessionId, nextTitle);
            if (renamed) {
                this.agentSessionTitle = nextTitle;
                const record = getAcpUiSession(this.sessionId);
                if (record !== undefined && oldUri !== undefined) {
                    moveAcpUiCustomEditorUri(oldUri, record.uri);
                    this.publishSessionTitle(nextTitle);
                }
                this.options.refreshChatsList?.();
            }
            this.post({
                type: "commandFeedback",
                message: renamed
                    ? `Renamed chat to "${nextTitle}".`
                    : "Rename failed for this chat.",
            });
            return;
        }

        if (parsed.type === "setSessionModel") {
            void (async () => {
                const b = this.bridge;
                if (b !== undefined) {
                    try {
                        await b.setSessionModel(parsed.modelId);
                    } catch (err: unknown) {
                        const msg = err instanceof Error ? err.message : String(err);
                        this.post({
                            type: "error",
                            message: `Model change failed: ${msg}`,
                        });
                    }
                } else {
                    this.pendingModelId = parsed.modelId;
                }
            })();
            return;
        }

        if (parsed.type === "setSessionConfigOption") {
            void (async () => {
                const b = this.bridge ?? (await this.ensureBridgeConnected());
                if (b === undefined) {
                    this.pendingConfigOption = {
                        configId: parsed.configId,
                        value: parsed.value,
                    };
                    return;
                }
                try {
                    await b.setSessionConfigOption(parsed.configId, parsed.value);
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err);
                    this.post({
                        type: "error",
                        message: `Config change failed: ${msg}`,
                    });
                }
            })();
            return;
        }

        if (parsed.type === "permissionResponse") {
            this.bridge?.handlePermissionResponse(parsed);
            return;
        }
        if (parsed.type === "cursorAskQuestionResponse") {
            this.bridge?.handleCursorAskQuestionResponse(parsed);
            return;
        }
        if (parsed.type === "cursorCreatePlanResponse") {
            this.bridge?.handleCursorCreatePlanResponse(parsed);
            return;
        }
        if (parsed.type === "openPlanFile") {
            try {
                await openPlanMarkdownInEditor({
                    requestId: parsed.requestId,
                    plan: parsed.plan,
                    ...(parsed.name !== undefined ? { name: parsed.name } : {}),
                });
            } catch (err: unknown) {
                const detail = err instanceof Error ? err.message : String(err);
                void window.showErrorMessage(`Could not open plan.md: ${detail}`);
            }
        }
    }
}

async function workspaceFilesForAutocomplete(): Promise<string[] | undefined> {
    const folder = workspace.workspaceFolders?.[0];
    if (folder === undefined) {
        return undefined;
    }
    const uris = await workspace.findFiles(
        new RelativePattern(folder, "**/*"),
        new RelativePattern(folder, "**/{node_modules,.git,dist,build,out,coverage,.next}/**"),
        maxWorkspaceFileAutocompleteEntries,
    );
    const files = uris
        .map((uri) => workspace.asRelativePath(uri, false))
        .filter((p) => p.length > 0)
        .sort((a, b) => a.localeCompare(b));
    return files.length > 0 ? files : undefined;
}
