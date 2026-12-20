import {
  Transcriber,
  type AnalysisPacket,
  type TranscriptionConfig,
} from "./transcription.ts";
self.onmessage = ({
  data,
}: {
  data: TranscriptionConfig & { port: MessagePort };
}) => {
  const tracker = new Transcriber(data);
  self.onmessage = ({ data }) => tracker.setThreshold(data.threshold);
  data.port.onmessage = ({ data }: { data: AnalysisPacket }) => {
    const result = tracker.push(data);
    if (result) self.postMessage(result);
  };
};
