import { PickFit, type DryBlock } from "./pick-fit.ts";
import type { Pick } from "./live-frets.ts";

self.onmessage = ({
  data,
}: {
  data: { port: MessagePort; rate: number; poly: boolean };
}) => {
  const fitter = new PickFit(data.rate, data.poly);
  function analyse({ data }: MessageEvent<DryBlock | Pick>) {
    const result = fitter.push(data);
    if (result) self.postMessage(result);
  }
  self.onmessage = analyse;
  data.port.onmessage = analyse;
};
