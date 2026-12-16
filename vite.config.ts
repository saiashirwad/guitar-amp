import { revision } from "./scripts/revision.ts";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig({
  define: {
    "import.meta.env.VITE_SOURCE_REVISION": JSON.stringify(revision()),
  },
  plugins: [viteSingleFile({ deleteInlinedFiles: false })],
});
