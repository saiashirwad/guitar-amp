import typegpu from "unplugin-typegpu/vite";
import { revision } from "./revision.ts";
import { build } from "vite";
import { resolve } from "node:path";
await build({
  define: {
    "import.meta.env.VITE_SOURCE_REVISION": JSON.stringify(revision()),
  },
  configFile: false,
  plugins: [typegpu()],
  root: resolve("scripts/bench"),
  base: "./",
  publicDir: false,
  build: {
    outDir: resolve(process.argv[2] ?? "dist/bench"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
