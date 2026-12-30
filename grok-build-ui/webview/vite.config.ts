import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

const dir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    clearMocks: false,
  },
  plugins: [react()],
  root: dir,
  base: "./",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: path.join(dir, "../media/grok-build-ui"),
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: path.join(dir, "src/main.tsx"),
      output: {
        format: "es",
        entryFileNames: "main.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "main[extname]",
      },
    },
  },
});