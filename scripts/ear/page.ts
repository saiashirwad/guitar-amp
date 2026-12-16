import { wave } from "./wave.ts";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import demoUrl from "../../public/riffs/blues.mp3?inline";
import { listen, rate, type Tone } from "./listen.ts";
import { octaves, path, type Stop } from "./route.ts";
import { guitar, harmony, chord, type Color } from "./sound.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { label } from "../../src/midi/notes.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const buttons = (id: string) => Array.from($(id).querySelectorAll("button"));
const hand = $<HTMLInputElement>("hand"),
  scroll = $("scroll"),
  score = $("score"),
  message = $("message");
const canvas = $<HTMLCanvasElement>("pitch"),
  pen = canvas.getContext("2d")!;
const kernel = compileCorrelator();
let clip = new Float32Array(0),
  notes: Tone[] = [],
  stops: Stop[] = [],
  shift = 0,
  colors: Color = "Bare",
  speed = 1;
let source = "Original",
  cursor = 0,
  length = 0,
  generation = 0;
let playing: HTMLAudioElement | undefined;
let take: MediaRecorder | undefined, recordLimit: number | undefined;
const time = (v: number) => "0:" + String(Math.floor(v)).padStart(2, "0");
// Give each attack a readable amount of space, then allot the rest by time.
function pos(t: number) {
  let add = 0;
  for (let i = 0; i < notes.length; i++) {
    const start = notes[i].start,
      end = notes[i + 1]?.start ?? length;
    if (t < start) break;
    add += Math.min(1, (t - start) / (end - start));
  }
  return 0.055 + 0.89 * ((0.36 * t) / length + (0.64 * add) / notes.length);
}
function seconds(x: number) {
  let a = 0,
    b = length;
  for (let i = 0; i < 18; i++) {
    const mid = (a + b) / 2;
    if (pos(mid) < x) a = mid;
    else b = mid;
  }
  return a;
}
function select(group: string, value: string) {
  for (const button of buttons(group))
    button.setAttribute("aria-pressed", String(button.textContent === value));
}
function position(t: number, follow = false) {
  cursor = t;
  $("time").textContent = time(t) + " / " + time(length);
  $("head").style.left = pos(t) * 100 + "%";
  buttons("tab").forEach((b, i) =>
    b.classList.toggle("current", t >= notes[i].start && t < notes[i].end),
  );
  const x = pos(t) * score.clientWidth;
  if (
    follow &&
    (x < scroll.scrollLeft || x > scroll.scrollLeft + scroll.clientWidth * 0.92)
  )
    scroll.scrollLeft = Math.max(0, x - scroll.clientWidth * 0.16);
}
function stop() {
  if (playing) {
    playing.onended = null;
    playing.pause();
    URL.revokeObjectURL(playing.src);
    playing = undefined;
  }
  $("play").setAttribute("aria-label", "Play");
  $("play").querySelector("path")!.setAttribute("d", "M6 3L21 12L6 21Z");
}
function play(from: number, only?: number) {
  stop();
  if (!notes.length || take) return;
  const voice = source === "Original" ? clip : guitar(notes, stops, length);
  const bed = harmony(
    notes.at(-1)!,
    length,
    only === undefined ? colors : "Bare",
  );
  const end =
    only !== undefined
      ? notes[only].end
      : colors === "Bare"
        ? voice.length / rate
        : bed.length / rate;
  const n = Math.ceil((end - from) * rate);
  if (n < 1) return;
  const pcm = new Float32Array(n);
  let max = 0.0001;
  for (const x of voice) max = Math.max(Math.abs(x), max);
  for (let i = 0; i < n; i++) {
    const j = i + Math.round(from * rate);
    pcm[i] =
      (((voice[j] ?? 0) * 0.55) / max + (bed[j] ?? 0)) *
      Math.min(1, i / 120, (n - i) / 1200);
  }
  const node = (playing = new Audio(URL.createObjectURL(wave(pcm))));
  node.preservesPitch = true;
  node.playbackRate = speed;
  void node.play().catch(() => {
    if (playing !== node) return;
    stop();
    message.textContent = "Tap play to enable sound.";
  });
  node.onended = () => {
    if (playing === node) {
      stop();
      position(only === undefined ? 0 : from, true);
    }
  };
  $("play").setAttribute("aria-label", "Stop");
  $("play").querySelector("path")!.setAttribute("d", "M5 4H19V20H5Z");
  function update() {
    if (playing !== node) return;
    position(Math.min(length, from + node.currentTime), true);
    requestAnimationFrame(update);
  }
  update();
}
function plot() {
  if (!notes.length) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  canvas.width = 2 * w;
  canvas.height = 2 * h;
  pen.scale(2, 2);
  const pitches = notes.flatMap((n) => n.points);
  const low = Math.min(...pitches) - 0.9,
    high = Math.max(...pitches) + 0.9;
  const y = (k: number) => h - 10 - ((h - 26) * (k - low)) / (high - low);
  for (const n of notes) {
    const a = pos(n.start) * w,
      b = pos(n.end) * w;
    pen.fillStyle = "#ebfce11b";
    pen.fillRect(a, y(n.key) - 5, b - a, 10);
    pen.beginPath();
    pen.strokeStyle = "#ccf1b9";
    pen.lineWidth = 2.4;
    pen.lineJoin = "round";
    n.points.forEach((k, i) =>
      pen.lineTo(a + ((b - a) * i) / n.points.length, y(k)),
    );
    pen.stroke();
    pen.beginPath();
    pen.strokeStyle = "#f9f4de3d";
    pen.lineWidth = 1;
    pen.moveTo(a, y(n.key) + 6);
    pen.lineTo(a, h);
    pen.stroke();
  }
}
function route() {
  if (!notes.length) return;
  stops = path(
    notes.map((n) => n.key + 12 * shift),
    +hand.value,
  );
  const allowed = octaves(notes.map((n) => n.key));
  buttons("octave").forEach(
    (b, i) => (b.disabled = !allowed.includes(shift + (i ? 1 : -1))),
  );
  $("octave").querySelector("span")!.textContent =
    shift === 0 ? "Original octave" : (shift > 0 ? "+" : "") + shift + " oct";
  $("fret").textContent = hand.value;
  const tab = $("tab");
  tab.replaceChildren();
  $("labels").replaceChildren();
  ["e", "B", "G", "D", "A", "E"].forEach((text, i) => {
    const row = document.createElement("div"),
      name = document.createElement("div");
    name.textContent = text;
    $("labels").append(name);
    row.className = "line";
    row.style.setProperty("--size", 1 + i * 0.28 + "px");
    tab.append(row);
  });
  score.style.minWidth = Math.ceil(notes.length * 61) + "px";
  stops.forEach((s, i) => {
    const el = document.createElement("button");
    el.textContent = String(s.fret);
    el.style.left = 100 * pos(notes[i].start) + "%";
    el.style.top = (100 * (s.string + 0.5)) / 6 + "%";
    el.title =
      label(s.key) + " · String " + (s.string + 1) + " · Fret " + s.fret;
    el.setAttribute("aria-label", el.title);
    el.onclick = () => play(notes[i].start, i);
    tab.append(el);
  });
  plot();
  position(cursor);
}
async function read(data: ArrayBuffer, demo = false) {
  const version = ++generation;
  stop();
  message.textContent = "Listening…";
  try {
    const context = new OfflineAudioContext(1, 1, rate);
    const decoded = await context.decodeAudioData(data);
    const start = decoded
      .getChannelData(0)
      .slice(0, Math.round(rate * (demo ? 6.24 : 12)));
    const melody = listen(start, await kernel);
    if (version !== generation) return;
    if (!melody.length)
      throw Error("Try one clear note at a time. Hold each for a moment.");
    const choices = octaves(melody.map((n) => n.key));
    if (!choices.length)
      throw Error("That spans too many frets. Try a shorter line.");
    shift = choices.sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    length = start.length / rate;
    notes = melody;
    $<HTMLAnchorElement>("find").href = "/harmony/#note=" + notes.at(-1)!.key;
    clip = start;
    hand.value = String(
      Math.min(
        18,
        Math.max(
          2,
          Math.round(Math.max(...notes.map((n) => n.key)) + 12 * shift - 66),
        ),
      ),
    );
    cursor = 0;
    scroll.scrollLeft = 0;
    source = "Original";
    select("source", source);
    colors = "Bare";
    $("shape").hidden = true;
    select("colors", colors);
    route();
    message.textContent =
      decoded.duration > 12 ? "Using the first 12 seconds." : "";
  } catch (err) {
    if (version === generation)
      message.textContent = err instanceof Error ? err.message : String(err);
  }
}
function demo() {
  fetch(demoUrl)
    .then((r) => r.arrayBuffer())
    .then((a) => read(a, true))
    .catch(() => (message.textContent = "Could not load the example."));
}
$("demo").onclick = demo;
const file = $<HTMLInputElement>("file");
$("load").onclick = () => file.click();
file.onchange = async () => {
  const audio = file.files?.[0];
  file.value = "";
  if (!audio) return;
  if (audio.size > 16 * 1024 * 1024) {
    message.textContent = "Choose a short clip under 16 MB.";
    return;
  }
  await read(await audio.arrayBuffer());
};
function endTake() {
  if (take?.state === "recording") take.stop();
  take?.stream.getTracks().forEach((t) => t.stop());
}
$("mic").onclick = async () => {
  if (take) {
    endTake();
    return;
  }
  stop();
  ++generation;
  $("mic").disabled = $("demo").disabled = $("load").disabled = true;
  let stream: MediaStream | undefined;
  const restore = () => {
    clearTimeout(recordLimit);
    stream?.getTracks().forEach((t) => t.stop());
    take = undefined;
    $("mic").classList.remove("active");
    $("mic").lastElementChild!.textContent = "Hum a phrase";
    $("demo").disabled = $("load").disabled = false;
  };
  try {
    message.textContent = "Allow the microphone. Your audio stays in this tab.";
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const parts: Blob[] = [];
    take = new MediaRecorder(stream);
    take.ondataavailable = (e) => parts.push(e.data);
    take.onstop = async () => {
      restore();
      await read(await new Blob(parts).arrayBuffer());
    };
    take.start();
    $("mic").classList.add("active");
    $("mic").lastElementChild!.textContent = "Stop";
    message.textContent = "Sing or hum one note at a time · up to 12 seconds";
    recordLimit = window.setTimeout(endTake, 12000);
  } catch {
    restore();
    message.textContent =
      "Microphone unavailable. Allow access or open a short recording.";
  } finally {
    $("mic").disabled = false;
  }
};
window.addEventListener("pagehide", endTake);
$("play").onclick = () => (playing ? stop() : play(0));
$("end").onclick = () =>
  notes.length && play(Math.max(0, notes.at(-1)!.start - 0.9));
buttons("source").forEach(
  (b) =>
    (b.onclick = () => {
      source = b.textContent!;
      select("source", source);
      play(playing && cursor < length - 0.1 ? cursor : 0);
    }),
);
buttons("colors").forEach(
  (b) =>
    (b.onclick = () => {
      colors = b.textContent as Color;
      select("colors", colors);
      $("shape").hidden = colors === "Bare";
      if (colors !== "Bare" && notes.length) {
        const { name, shape } = chord(notes.at(-1)!.key, colors);
        $("shape").textContent =
          name + "   ·   low to high    " + shape.join("  ");
      }
      $("end").click();
    }),
);
hand.oninput = () => {
  stop();
  route();
};
buttons("octave").forEach(
  (b, i) =>
    (b.onclick = () => {
      stop();
      shift += i ? 1 : -1;
      route();
      source = "Guitar";
      select("source", source);
      play(0);
    }),
);
$("speed").onclick = () => {
  speed = speed === 1 ? 0.75 : speed === 0.75 ? 0.5 : 1;
  $("speed").textContent = speed + "×";
  if (playing) playing.playbackRate = speed;
};
canvas.onclick = (e) =>
  play(Math.min(length - 0.05, seconds(e.offsetX / canvas.clientWidth)));
window.addEventListener("resize", plot);
demo();
