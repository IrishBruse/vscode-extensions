import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

const require = createRequire(import.meta.url);
const dir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(dir, "../../media/markdownInline");
const monacoRoot = path.join(path.dirname(require.resolve("monaco-editor")), "../..");
const monacoEditorMainCss = path.join(monacoRoot, "min/vs/editor/editor.main.css");

const mermaidMarkers = [
    "/mermaid/",
    "\\mermaid\\",
    "@mermaid-js",
    "chevrotain",
    "cytoscape",
    "dagre-d3-es",
    "/d3/",
    "/d3-",
    "khroma",
    "roughjs",
    "dompurify",
    "elkjs",
    "katex",
    "marked",
    "stylis",
    "dayjs",
    "@braintree/sanitize-url",
    "@iconify/",
    "@upsetjs/venn",
    "d3-sankey",
    "ts-dedent",
    "es-toolkit",
];

function isMermaidModule(id: string): boolean {
    return (
        id.includes("node_modules") &&
        !id.includes("monaco-editor") &&
        mermaidMarkers.some((marker) => id.includes(marker))
    );
}

const mermaidUsedByEditor = new Map<string, boolean>();

function mermaidUsedByEditorModule(
    id: string,
    getModuleInfo: (moduleId: string) => { importers: readonly string[] } | null,
): boolean {
    const known = mermaidUsedByEditor.get(id);
    if (known !== undefined) {
        return known;
    }
    mermaidUsedByEditor.set(id, false);
    if (!isMermaidModule(id)) {
        mermaidUsedByEditor.set(id, true);
        return true;
    }
    const info = getModuleInfo(id);
    const used =
        info?.importers.some((importer) => mermaidUsedByEditorModule(importer, getModuleInfo)) ??
        false;
    mermaidUsedByEditor.set(id, used);
    return used;
}

function resetMermaidChunkCache() {
    return {
        name: "reset-mermaid-chunk-cache",
        buildStart() {
            mermaidUsedByEditor.clear();
        },
    };
}

export default defineConfig({
    root: dir,
    base: "./",
    publicDir: false,
    plugins: [resetMermaidChunkCache()],
    resolve: {
        alias: {
            "monaco-editor/min/vs/editor/editor.main.css": monacoEditorMainCss,
        },
    },
    build: {
        outDir,
        emptyOutDir: true,
        cssCodeSplit: false,
        modulePreload: false,
        target: "es2024",
        minify: true,
        chunkSizeWarningLimit: 10_000,
        rollupOptions: {
            // `styles-boot` exists so Monaco + preview CSS always emit as editor.css
            // even when the webview loads that sheet via a deferred <link>.
            input: {
                editor: path.join(dir, "lib/webview.ts"),
                "styles-boot": path.join(dir, "lib/styles/bundle.ts"),
            },
            output: {
                format: "es",
                entryFileNames: (chunk) =>
                    chunk.name === "styles-boot" ? "styles-boot.js" : "editor.js",
                chunkFileNames: "[name]-[hash].js",
                assetFileNames: "editor[extname]",
                // Mermaid is one lazy chunk. Keep Vite's preload helper in its own chunk.
                // A helper inside the Mermaid chunk makes editor.js import the whole bundle.
                // Call getModuleInfo through a function so `this` stays on the chunk context.
                codeSplitting: {
                    groups: [
                        {
                            name: "preload",
                            test: (id: string) => id.includes("preload-helper"),
                            priority: 20,
                            minSize: 0,
                            includeDependenciesRecursively: false,
                        },
                        {
                            debugName: "mermaid",
                            name: (id, ctx) => {
                                const getModuleInfo = (moduleId: string) =>
                                    ctx.getModuleInfo(moduleId);
                                if (
                                    !isMermaidModule(id) ||
                                    mermaidUsedByEditorModule(id, getModuleInfo)
                                ) {
                                    return undefined;
                                }
                                return "mermaid";
                            },
                            priority: 10,
                            minSize: 0,
                        },
                    ],
                },
            },
        },
    },
});
