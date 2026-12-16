import { batchKernel, jsKernel } from "./cpu.ts";
let run: ReturnType<typeof batchKernel>;
self.onmessage = ({ data }) => {
  run ??= batchKernel(jsKernel(), data.length / 2048);
  self.postMessage(run(data));
};
