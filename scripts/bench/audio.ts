import { createAmpNode } from "../../src/amp/node.ts";
import { presets } from "../../src/amp/presets.ts";
import { instruments } from "../../src/midi/bank.ts";
import { MidiEngine } from "../../src/midi/engine.ts";
import type { Detection } from "../../src/midi/listener.ts";

// Both edges use the same audio frame clock. The third inlet pulls the
// production processor through the graph. Nothing is written to the output.
const monitor = `
class Monitor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const {start,gap,count,threshold}=options.processorOptions
    this.start=start
    this.gap=gap
    this.threshold=threshold
    this.edges=Array.from({length:count},()=>[null,null])
  }
  process(inputs,outputs) {
    const size=outputs[0][0].length
    for(let i=0;i<size;i++){
      const frame=currentFrame+i-this.start
      if(frame<0)continue
      const k=Math.floor(frame/this.gap)
      if(k>=this.edges.length){
        this.port.postMessage({edges:this.edges,quantum:size})
        return false
      }
      if(frame%this.gap>this.gap*.6)continue
      const pair=this.edges[k]
      for(let port=0;port<2;port++){
        if(pair[port]!==null)continue
        for(const channel of inputs[port]){
          if(Math.abs(channel[i])>this.threshold){
            pair[port]=frame
            break
          }
        }
      }
    }
    return true
  }
}
registerProcessor("onset-probe", Monitor)
`;

type Edges = { edges: [number | null, number | null][]; quantum: number };

function plucks(audio: AudioContext, keys: number[], gap: number) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, keys.length * gap, rate);
  const samples = buffer.getChannelData(0);
  keys.forEach((key, j) => {
    const hz = 440 * 2 ** ((key - 69) / 12);
    for (let i = 0; i < 0.22 * rate; i++) {
      const t = i / rate,
        angle = 2 * Math.PI * hz * t;
      samples[j * gap + i] =
        0.12 *
        Math.min(1, i / 36) *
        Math.exp(-10 * t) *
        (Math.sin(angle) +
          0.54 * Math.sin(2 * angle) +
          0.38 * Math.sin(3 * angle) +
          0.15 * Math.sin(4 * angle));
    }
  });
  return buffer;
}

/** Synthetic input to first audible-level synth sample. Excludes device I/O. */
export async function audioProbe(
  latencyHint: AudioContextLatencyCategory | number = 0,
): Promise<Record<string, unknown>> {
  const audio = new AudioContext({
    latencyHint,
    sampleRate: 48000,
  });
  const midi = new MidiEngine();
  let amp: AudioWorkletNode | undefined,
    tap: AudioWorkletNode | undefined,
    source: AudioBufferSourceNode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Audio probe exceeded 10.5 seconds")),
      10500,
    );
  });
  try {
    await Promise.race([
      timeout,
      Promise.all([
        audio.resume(),
        createAmpNode(audio, presets[0], false).then((node) => {
          amp = node;
        }),
        audio.audioWorklet.addModule(
          "data:text/javascript;base64," + btoa(monitor),
        ),
      ]),
    ]);
    const rate = audio.sampleRate;
    const keys = [
      40, 45, 50, 55, 59, 64, 69, 76, 40, 45, 50, 55, 59, 64, 69, 76,
    ];
    const gap = Math.round(rate * 0.49),
      threshold = 0.001;
    source = audio.createBufferSource();
    source.buffer = plucks(audio, keys, gap);
    if (!amp) throw Error("Processor failed to load");
    const piano = instruments.indexOf("Electric Piano");
    if (piano < 0) throw Error("Electric Piano patch unavailable");
    const rendered = audio.createGain();
    midi.select(piano);
    midi.settings("exact", 0);
    midi.solo = true;
    midi.color(0.5, 0);
    midi.init(audio, amp.port, rendered);
    midi.enable(true);
    midi.source(true);
    const start = Math.ceil(audio.currentTime * rate) + Math.round(rate * 0.14);
    tap = new AudioWorkletNode(audio, "onset-probe", {
      numberOfInputs: 3,
      outputChannelCount: [1],
      processorOptions: { start, gap, count: keys.length, threshold },
    });
    const pitchConfirmed = keys.map(() => false);
    amp.port.onmessage = ({ data }: { data: Detection }) => {
      const frame = data.frame - start;
      const k = Math.floor(frame / gap);
      if (
        k >= 0 &&
        k < keys.length &&
        frame % gap < gap * 0.6 &&
        data.pitches.some((n) => Math.abs(n.midi - keys[k]) < 0.5)
      )
        pitchConfirmed[k] = true;
      midi.detect(data);
    };
    const measured = new Promise<Edges>((resolve, reject) => {
      tap!.port.onmessage = ({ data }) => resolve(data);
      tap!.onprocessorerror = amp!.onprocessorerror = () =>
        reject(new Error("AudioWorklet failed during onset measurement"));
    });
    source.connect(tap, 0, 0);
    rendered.connect(tap, 0, 1);
    source.connect(amp).connect(tap, 0, 2);
    tap.connect(audio.destination);
    source.start(start / rate);
    const { edges, quantum } = await Promise.race([measured, timeout]);
    const ms = (frames: number) => Math.round((1e5 * frames) / rate) / 100;
    const times = edges.map(([input, output]) =>
      input === null || output === null || output < input
        ? null
        : ms(output - input),
    );
    const sorted = times
      .filter((x): x is number => x !== null)
      .sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length
      ? (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
      : null;
    return {
      latencyHint,
      rate,
      quantum,
      keys,
      threshold,
      times,
      median,
      max: sorted.at(-1) ?? null,
      detected: sorted.length,
      pitchConfirmed,
      base: audio.baseLatency ?? null,
      output: audio.outputLatency ?? null,
      units:
        "Graph onset in ms. AudioContext base and output latency in seconds, excluded from graph onset.",
    };
  } finally {
    clearTimeout(timer);
    if (amp) amp.port.onmessage = null;
    midi.source(false);
    source?.disconnect();
    amp?.port.close();
    tap?.port.close();
    amp?.disconnect();
    tap?.disconnect();
    await audio.close();
  }
}
