// Paste into a fresh page's DevTools console before connecting. Intercepts
// capture for this tab only. Reload to restore real interface access.
(async () => {
  const audio = new AudioContext({
    sampleRate: 48000,
    latencyHint: "interactive",
  });
  await audio.resume();
  const rate = audio.sampleRate;
  const processor = `class Monitor extends AudioWorkletProcessor {
    process(inputs,outputs) {
      const x=inputs[0][0]
      if(x){
        let peak=0
        for (let i=0;i<x.length;i++) peak=Math.max(peak,Math.abs(x[i]))
        if(peak>.001)this.port.postMessage([currentFrame,peak])
      }
      return true
    }
  }
  registerProcessor("probe",Monitor)`;
  await audio.audioWorklet.addModule(
    "data:text/javascript;base64," + btoa(processor),
  );
  const frames = [];
  const tap = new AudioWorkletNode(audio, "probe");
  tap.port.onmessage = (e) => frames.push(e.data);
  tap.connect(audio.destination);
  const stream = audio.createMediaStreamDestination().stream;
  const input = audio.createGain();
  window.AudioContext = function () {
    return audio;
  };
  audio.createMediaStreamSource = () => input;
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (...args) {
    if (args[0] === audio.destination) connect.call(this, tap);
    return connect.apply(this, args);
  };
  navigator.mediaDevices.enumerateDevices = async () => [
    { deviceId: "lab", kind: "audioinput", label: "Probe" },
  ];
  navigator.mediaDevices.getUserMedia = async () => stream;
  window.probe = async function () {
    frames.length = 0;
    const tests = [
      40, 45, 50, 55, 59, 64, 69, 76, 40, 45, 50, 55, 59, 64, 69, 76,
    ];
    const start = Math.ceil(audio.currentTime * rate) + Math.round(rate * 0.12);
    const gap = Math.round(rate * 1.0);
    const data = audio.createBuffer(1, gap * tests.length, rate);
    const samples = data.getChannelData(0);
    tests.forEach((key, j) => {
      for (let i = 0; i < 0.22 * rate; i++) {
        const t = i / rate,
          angle = 2 * Math.PI * 440 * 2 ** ((key - 69) / 12) * t;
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
    const src = audio.createBufferSource();
    src.buffer = data;
    src.connect(input);
    src.start(start / rate);
    await new Promise((resolve) => (src.onended = resolve));
    // A sustained patch or room tail may already be audible at the next
    // attack. Refuse to count this as an instant response.
    const times = tests.map((key, i) => {
      const first = start + i * gap;
      if (frames.some(([n]) => n >= first - 0.02 * rate && n < first))
        return null;
      const match = frames.find(([n]) => n >= first && n < first + gap * 0.6);
      return match ? Math.round(((match[0] - first) * 1000) / rate) : null;
    });
    const sorted = times.filter((x) => x !== null).sort((a, b) => a - b);
    return {
      rate,
      times,
      median: sorted[Math.floor(sorted.length / 2)],
      max: sorted.at(-1),
      output: audio.outputLatency,
      base: audio.baseLatency,
    };
  };
  return "Select Electric Piano, Exact and Solo. Connect Probe and run await probe(). Audible tails invalidate affected timings.";
})();
