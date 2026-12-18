import type { AgentStatus } from "../types";

const LEADING_SPINNER = /^\s*[\u2801-\u28FF]\s*/u;
const ACTION_REQUIRED = /action\s+required/i;
const TRAILING_GROK = /(?:^|\s+-\s+)grok\s*$/i;
/** Herdr `terminal/title.rs` activity glyphs (one leading cell only). */
const CLAUDE_ACTIVITY_GLYPHS = "·✢✳✶✻✽◐◓◑◒";

export type GrokTitleInsight = {
    status: AgentStatus;
    /** Short UI hint (activity, approval, etc.). */
    statusDetail?: string;
    /** OSC title with spinner / warning chrome removed for labels. */
    cleanTitle: string;
    /** Chat/session title when present in the OSC body (after Thinking). */
    chatTitleFromOsc?: string;
};

export function stripLeadingActivityGlyph(title: string): string {
    const trimmed = title.trim();
    if (!trimmed) {
        return "";
    }
    const firstCode = trimmed.codePointAt(0);
    if (firstCode === undefined) {
        return trimmed;
    }
    const firstChar = String.fromCodePoint(firstCode);
    const recognized =
        (firstCode >= 0x2800 && firstCode <= 0x28ff) || CLAUDE_ACTIVITY_GLYPHS.includes(firstChar);
    const rest = trimmed.slice(firstChar.length);
    if (recognized && (rest.length === 0 || /^\s/.test(rest))) {
        return rest.trim();
    }
    return trimmed;
}

export function stripBrailleSpinner(text: string): string {
    return text
        .replace(/[\u2800-\u28FF]/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
}

export function insightFromGrokTitle(raw: string, workspaceBasename?: string): GrokTitleInsight {
    const trimmed = raw.trim();
    if (!trimmed) {
        return { status: "unknown", cleanTitle: "" };
    }

    if (ACTION_REQUIRED.test(trimmed)) {
        return parseBlocked(trimmed);
    }

    if (LEADING_SPINNER.test(trimmed) || /(?:^|\s)[\u2801-\u28FF](?:\s|$)/u.test(trimmed)) {
        return parseWorking(trimmed, workspaceBasename);
    }

    const withoutBraille = trimmed.replace(/[\u2800-\u28FF]/g, "").trim();
    if (TRAILING_GROK.test(withoutBraille) || /^grok$/i.test(withoutBraille)) {
        return parseIdle(withoutBraille || trimmed, workspaceBasename);
    }

    if (/grok/i.test(trimmed)) {
        return parseIdle(withoutBraille, workspaceBasename);
    }

    return { status: "unknown", cleanTitle: withoutBraille };
}

function parseIdle(body: string, workspaceBasename?: string): GrokTitleInsight {
    const { display, chatTitleFromOsc } = splitGrokTitleBody(body, workspaceBasename);
    return {
        status: "idle",
        cleanTitle: display || body,
        chatTitleFromOsc,
        statusDetail: chatTitleFromOsc,
    };
}

function parseBlocked(title: string): GrokTitleInsight {
    const cleanTitle = title
        .replace(/^\s*[^\w]*action\s+required\s*[-–—|:\s]*/iu, "")
        .replace(/[\u2800-\u28FF]/g, "")
        .trim();
    const context = cleanTitle.split(/\s+-\s+/)[0]?.trim();
    const detail =
        context && !/^grok$/i.test(context) ? classifyBlockedDetail(context) : "Needs approval";
    return {
        status: "blocked",
        statusDetail: detail,
        cleanTitle: cleanTitle || stripBrailleSpinner(title),
    };
}

function classifyBlockedDetail(context: string): string {
    const lower = context.toLowerCase();
    if (/\bplan\b/.test(lower) || /approve/.test(lower)) {
        return "Approve plan";
    }
    if (/question|answer|ask/.test(lower)) {
        return "Answer question";
    }
    if (/permission|allow|deny|proceed/.test(lower)) {
        return "Permission";
    }
    if (context.length <= 48) {
        return context;
    }
    return "Needs approval";
}

function parseWorking(title: string, workspaceBasename?: string): GrokTitleInsight {
    const body = stripLeadingActivityGlyph(title);
    const { activity, display, chatTitleFromOsc } = splitGrokTitleBody(body, workspaceBasename);
    const statusDetail = formatWorkingDetail(activity, chatTitleFromOsc);
    const cleanTitle = display || stripBrailleSpinner(body);

    return {
        status: "working",
        statusDetail,
        cleanTitle,
        chatTitleFromOsc,
    };
}

export function formatWorkingDetail(
    activity: string,
    chatTitleFromOsc?: string,
): string | undefined {
    const trimmed = activity.trim();
    if (!trimmed) {
        return chatTitleFromOsc;
    }
    if (/^thinking$/i.test(trimmed) && chatTitleFromOsc) {
        return `Thinking - ${chatTitleFromOsc}`;
    }
    return trimmed;
}

export function splitGrokTitleBody(
    body: string,
    workspaceBasename?: string,
): { activity: string; display: string; chatTitleFromOsc?: string } {
    let text = body.replace(/\s+-\s+grok\s*$/i, "").trim();
    const parts = text
        .split(/\s+-\s+/)
        .map((part) => part.trim())
        .filter(Boolean);
    const ws = workspaceBasename?.trim().toLowerCase();
    const kept = ws ? parts.filter((part) => part.toLowerCase() !== ws) : parts;

    const thinkingIndex = kept.findIndex((part) => /^thinking$/i.test(part));
    let chatTitleFromOsc: string | undefined;
    if (thinkingIndex >= 0) {
        const after = kept.slice(thinkingIndex + 1);
        if (after.length > 0) {
            chatTitleFromOsc = after.join(" - ");
        }
    } else if (kept.length === 1 && !isGenericGrokActivity(kept[0] ?? "")) {
        chatTitleFromOsc = kept[0];
    }

    const activity = kept.join(" - ").trim();
    return { activity, display: activity, chatTitleFromOsc };
}

export function isGenericGrokActivity(text: string): boolean {
    return /^(thinking|waiting(?:\s+on\b.*)?)(?:…|\.\.\.)?$/i.test(text.trim());
}

export function mergeGrokChatTitle(
    insight: GrokTitleInsight,
    sessionChatTitle: string | undefined,
): GrokTitleInsight {
    const chatTitle = insight.chatTitleFromOsc ?? sessionChatTitle;
    if (!chatTitle) {
        return insight;
    }

    let statusDetail = insight.statusDetail;
    if (insight.status === "working" && insight.statusDetail) {
        statusDetail = formatWorkingDetail(insight.statusDetail, chatTitle);
    } else if (insight.status === "working" && isGenericGrokActivity(insight.statusDetail ?? "")) {
        statusDetail = `Thinking - ${chatTitle}`;
    } else if (insight.status === "idle" && (!statusDetail || /^grok$/i.test(statusDetail))) {
        statusDetail = chatTitle;
    }

    return {
        ...insight,
        statusDetail,
        chatTitleFromOsc: insight.chatTitleFromOsc ?? sessionChatTitle,
    };
}
