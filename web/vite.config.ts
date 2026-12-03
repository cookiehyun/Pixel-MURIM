import { cpSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type ResolvedConfig } from "vite";

let publicData: string;

// The game data (moves, sprites, stages) is forked from the Excel version (../data) so the web game can grow on its own.
export default defineConfig({
  base: "./",
  publicDir: "data",
  build: { outDir: "dist", assetsInlineLimit: 0, copyPublicDir: false },
  plugins: [{
    name: "copy-game-data",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      publicData = config.publicDir;
    },
    writeBundle({ dir }) {
      if (!dir) throw new Error("Expected a game build directory");
      const archive = resolve(publicData, "hi/sd/danwoo_f_legacy");
      cpSync(publicData, dir, { recursive: true, filter: source => source !== archive });
    },
  }],
  // shown small on the title screen, to tell which build a browser is running
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(5, 16).replace("T", " ")) },
});
