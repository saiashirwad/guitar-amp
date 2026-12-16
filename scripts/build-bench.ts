import { build } from "vite";
import { resolve } from "node:path";
await build({
  configFile: false,
  root: resolve("scripts/bench"),
  base: "./",
  publicDir: false,
  build: {
    outDir: resolve(process.argv[2] ?? "dist/bench"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
