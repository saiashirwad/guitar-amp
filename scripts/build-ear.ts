import { build } from "vite";
import { resolve } from "node:path";
import { viteSingleFile } from "vite-plugin-singlefile";
await build({
  configFile: false,
  root: resolve("scripts/ear"),
  publicDir: false,
  plugins: [viteSingleFile()],
  build: { outDir: resolve(process.argv[2] ?? "dist/ear"), emptyOutDir: true },
});
