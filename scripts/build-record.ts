import { resolve } from "node:path";
import { build } from "vite";
import { revision } from "./revision.ts";

await build({
  configFile: false,
  root: resolve("record"),
  base: "/record/",
  publicDir: false,
  define: {
    "import.meta.env.VITE_SOURCE_REVISION": JSON.stringify(revision()),
  },
  build: {
    outDir: resolve(process.argv[2] ?? "dist/record"),
    emptyOutDir: true,
  },
});
