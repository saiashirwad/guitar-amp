import { amplifier } from "../../src/amp/model.ts";
import { presets } from "../../src/amp/presets.ts";
import { label } from "../../src/midi/notes.ts";
import type { Report, Trace } from "./analysis.ts";
import { score } from "./metrics.ts";
import { audition, measure, spectrum, db } from "./dsp.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const { rate, reports }: { rate: number; reports: Report[] } = JSON.parse(
  $("data").textContent!,
);
const clip = $<HTMLSelectElement>("clip"),
  tracker = $<HTMLSelectElement>("tracker");
const a = $<HTMLSelectElement>("a"),
  b = $<HTMLSelectElement>("b");
for (const r of reports) clip.add(new Option(r.name));
for (const picker of [a, b])
  for (const p of presets) picker.add(new Option(p.name));
b.selectedIndex = 1;
const dryColor = "#929a9b",
  mint = "#80ddc2",
  orange = "#ffb06a";
function signal(name: string, samples: Float32Array, color: string) {
  return { name, samples, color, ...measure(samples) };
}
type Signal = ReturnType<typeof signal>;
let tracks: Record<string, Signal> = {};
let current: Report;
let detected: Trace;
let mode = "a",
  duration = 0,
  start = 0,
  cursor = 0;
let context: AudioContext | undefined;
let source: AudioBufferSourceNode | undefined, gain: GainNode | undefined;
const match = $<HTMLInputElement>("match"),
  seek = $<HTMLInputElement>("scrub");
const buttons =
  document.querySelectorAll<HTMLButtonElement>("button[data-mode]");
function seekTo(t: number) {
  cursor = t;
  if (source) play();
}
function stop() {
  if (source && gain && context) {
    gain.gain.setTargetAtTime(0, context.currentTime, 0.003);
    source.stop(context.currentTime + 0.018);
    source = undefined;
  }
  $("play").textContent = "Play";
}
function play() {
  stop();
  const ctx = (context ??= new AudioContext());
  void ctx.resume();
  const active = tracks[mode];
  const buffer = ctx.createBuffer(1, active.samples.length, rate);
  buffer.getChannelData(0).set(active.samples);
  source = ctx.createBufferSource();
  source.buffer = buffer;
  gain = ctx.createGain();
  gain.gain.value = 0;
  const quiet = Math.min(tracks.dry.rms, tracks.a.rms, tracks.b.rms);
  const target = match.checked
    ? Math.min(1, quiet / Math.max(active.rms, 1e-6))
    : 1;
  gain.gain.setTargetAtTime(target * 0.66, ctx.currentTime, 0.003);
  source.connect(gain).connect(ctx.destination);
  if (cursor >= duration) cursor = 0;
  start = ctx.currentTime - cursor;
  source.start(ctx.currentTime, cursor);
  $("play").textContent = "Pause";
}
function select(key: string) {
  mode = key;
  for (const button of buttons) {
    button.hidden = !(button.dataset.mode! in tracks);
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  if (source) play();
}
for (const button of buttons)
  button.onclick = () => select(button.dataset.mode!);
$("play").onclick = () => (source ? stop() : play());
match.onchange = () => select(mode);
seek.oninput = () => seekTo(Number(seek.value));
function update() {
  if (context && source) {
    cursor = context.currentTime - start;
    if (cursor >= duration) {
      stop();
      cursor = 0;
    }
  }
  seek.value = String(cursor);
  document.body.style.setProperty(
    "--position",
    (cursor / duration) * 100 + "%",
  );
  $("clock").textContent =
    cursor.toFixed(2) + " / " + duration.toFixed(2) + " s";
  const notes =
    detected.frames[Math.floor((cursor * rate) / detected.hop)] ?? [];
  $("notes").textContent =
    notes
      .map(
        (n) =>
          label(n.midi) +
          " · " +
          n.midi.toFixed(2) +
          " · " +
          Math.round(127 * n.velocity),
      )
      .join("    ") || "—";
  requestAnimationFrame(update);
}
function canvas(id: string) {
  const c = $<HTMLCanvasElement>(id);
  const w = (c.width = c.clientWidth * 2),
    h = (c.height = c.clientHeight * 2);
  const pen = c.getContext("2d")!;
  pen.font = "22px system-ui";
  pen.lineWidth = 2.5;
  function line(y: number, text: string) {
    pen.fillStyle = "#434748";
    pen.fillRect(0, y, w, 1);
    pen.fillStyle = "#d3d6d4";
    pen.fillText(text, 5, y - 5);
  }
  if (id !== "spectrum") {
    c.onclick = (e) => seekTo((e.offsetX / c.clientWidth) * duration);
    const step = duration <= 4 ? 0.5 : duration <= 9 ? 1 : 2;
    for (let t = step; t < duration; t += step) {
      const x = (t * w) / duration;
      pen.fillStyle = "#373e3e";
      pen.fillRect(x, 0, 1, h);
      pen.fillStyle = "#b8bebe";
      pen.fillText(t + "s", x + 5, h - 6);
    }
  }
  return { w, h, pen, line };
}
function renderAmps() {
  const tracksAB = [tracks.dry, tracks.a, tracks.b];
  $("levels").innerHTML = tracksAB
    .map(
      (t) =>
        '<tr style="color:' +
        t.color +
        '"><td>' +
        t.name +
        "</td><td>" +
        db(t.rms).toFixed(1) +
        "</td><td>" +
        db(t.peak).toFixed(1) +
        "</td><td>" +
        (db(t.peak) - db(t.rms)).toFixed(1) +
        "</td></tr>",
    )
    .join("");
  for (const id of ["wave", "level", "spectrum"]) {
    const { w, h, pen, line } = canvas(id);
    if (id === "wave") line(h / 2, "0");
    else
      for (let i = 1; i <= 4; i++)
        line((i * h) / 4, String(-i * (id === "level" ? 15 : 24)));
    const logX = (hz: number) => (Math.log(hz / 40) / Math.log(16000 / 40)) * w;
    if (id === "spectrum")
      for (const f of [60, 150, 400, 1000, 3000, 8000]) {
        pen.fillStyle = "#474c50";
        pen.fillRect(logX(f), 0, 1, h);
        pen.fillStyle = "#c3c6c5";
        pen.fillText(f + " Hz", logX(f), h - 8);
      }
    for (const t of tracksAB) {
      pen.strokeStyle = t.color;
      pen.beginPath();
      if (id === "spectrum") {
        spectrum(t.samples).forEach((v, i) => {
          if (i > 3) pen.lineTo(logX((i * rate) / 4096), (-v * h) / 96);
        });
      } else if (id === "wave") {
        t.wave.forEach((v, i) =>
          pen.lineTo((i * w) / t.wave.length, ((1 - v) * h) / 2),
        );
        for (let i = t.wave.length - 1; i >= 0; i--)
          pen.lineTo((i * w) / t.wave.length, ((1 - t.lower[i]) * h) / 2);
      } else
        t.dynamics.forEach((v, i) =>
          pen.lineTo((i * w) / t.dynamics.length, (-v * h) / 60),
        );
      pen.stroke();
    }
  }
}
function plotPitches() {
  const { w, h, pen, line } = canvas("pitch");
  const keys = [...detected.frames, ...(current.truth?.frames ?? [])]
    .flat()
    .map((n) => n.midi);
  const low = keys.length ? Math.floor(Math.min(...keys)) - 1 : 40,
    high = keys.length ? Math.ceil(Math.max(...keys)) + 1 : 70;
  const y = (midi: number) => ((high - midi) / (high - low)) * h;
  for (let k = low; k < high; k += Math.ceil((high - low) / 10))
    line(y(k), label(k));
  function plot(trace: Trace, color: string, thickness: number) {
    pen.fillStyle = color;
    trace.frames.forEach((frame, i) => {
      const width = (trace.hop * w) / (duration * rate);
      for (const n of frame) {
        pen.globalAlpha = 0.55 + 0.45 * n.velocity;
        pen.fillRect(
          i * width,
          y(n.midi) - thickness / 2,
          width + 1,
          thickness,
        );
        if (n.attack) pen.fillRect(i * width, 0, 3, 16);
      }
    });
    pen.globalAlpha = 1;
  }
  if (current.truth) plot(current.truth, orange, 8);
  plot(detected, mint, 4);
}
function pitchMode() {
  return tracker.value as "solo" | "poly";
}
function tracking() {
  detected = current[pitchMode()];
  tracks.detected = signal(
    "Detected",
    audition(detected, tracks.dry.samples.length, rate),
    mint,
  );
  $("scores").innerHTML = reports
    .map((r) => {
      if (!r.truth) return "";
      const s = score(r[pitchMode()], r.truth, rate);
      return (
        "<tr><td>" +
        r.name +
        "</td><td>" +
        (100 * s.precision).toFixed(1) +
        "%</td><td>" +
        (100 * s.recall).toFixed(1) +
        "%</td><td>" +
        (s.cents?.toFixed(1) ?? "—") +
        " ¢</td><td>" +
        s.detected +
        " / " +
        s.attacks +
        "</td><td>" +
        (s.delay?.toFixed(1) ?? "—") +
        " ms</td></tr>"
      );
    })
    .join("");
  $("legend").hidden = !current.truth;
  $("metrics").textContent = current.truth
    ? "Generated string modes with known pitch and attack times. Vertical marks at the top show explicit pick events."
    : "No reference annotation for this recording.";
  plotPitches();
  select(mode in tracks ? mode : "dry");
}
function compare() {
  for (const [id, picker] of [
    ["a", a],
    ["b", b],
  ] as const) {
    const tone = presets[picker.selectedIndex];
    if (tracks[id]?.name === tone.name) continue;
    const amp = amplifier(rate, tone);
    tracks[id] = signal(
      tone.name,
      tracks.dry.samples.map((s) => amp(s * 0.35)),
      id === "a" ? mint : orange,
    );
  }
  renderAmps();
  select(mode);
}
function load() {
  stop();
  cursor = 0;
  current = reports[clip.selectedIndex];
  $("description").textContent = current.description;
  const bytes = Uint8Array.from(atob(current.pcm), (v) => v.charCodeAt(0));
  const raw = new Int16Array(bytes.buffer);
  const dry = new Float32Array(raw.length + rate);
  dry.set(Float32Array.from(raw, (x) => x / 32768));
  duration = dry.length / rate;
  seek.max = String(duration);
  tracks = { dry: signal("Dry", dry, dryColor) };
  if (current.truth)
    tracks.reference = signal(
      "Reference",
      audition(current.truth, dry.length, rate),
      orange,
    );
  compare();
  tracking();
}
clip.onchange = load;
a.onchange = b.onchange = compare;
tracker.onchange = tracking;
window.onresize = () => {
  renderAmps();
  plotPitches();
};
load();
update();
