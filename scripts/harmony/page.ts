import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import {
  createIcons,
  Mic,
  AudioLines,
  Eye,
  Play,
  Undo2,
  Shuffle,
  Repeat,
  StepForward,
  Plus,
  X,
} from "lucide";
import { label } from "../../src/midi/notes.ts";
import { start, closer, type Round } from "./choices.ts";
import {
  range,
  register,
  voicings,
  type Anchor,
  type Chord,
} from "./voicings.ts";
import { diagram, stringsArt } from "./art.ts";
import { Player, single, type Hit } from "./player.ts";
import { hum } from "./hum.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const pads = Array.from(document.querySelectorAll<HTMLButtonElement>(".pad"));
const choices = Array.from(document.querySelectorAll<HTMLElement>(".choice"));
const player = new Player(),
  history: Round[] = [];
const storageKey = "harmony-loop-v1";
const note = Number(new URLSearchParams(location.hash.slice(1)).get("note"));
let round = start(
  Number.isInteger(note) && note >= 30 && note <= 95 ? note : 62,
  "top",
);
let reveal = false,
  lead = true,
  busy: AbortController | undefined;
const tempo = $<HTMLInputElement>("tempo");
const step = () => 120 / Number(tempo.value);
const status = $("status");

type Entry = { chord: Chord; mode: Anchor };
function restore(): Entry[] {
  try {
    const records = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return records
      .slice(0, 8)
      .flatMap(
        ({ mode, key, name }: { mode: Anchor; key: number; name: string }) => {
          if ((mode !== "top" && mode !== "bass") || !Number.isInteger(key))
            return [];
          const chord = voicings(key, mode).find((c) => c.name === name);
          return chord ? [{ mode, chord }] : [];
        },
      );
  } catch {
    return [];
  }
}
const loop = restore();
const save = () => {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(
        loop.map(({ chord, mode }) => ({
          mode,
          key: chord[mode],
          name: chord.name,
        })),
      ),
    );
  } catch {
    status.textContent = "This loop will last until you reload.";
  }
};
function pressed(id: string, value: boolean) {
  $(id).setAttribute("aria-pressed", String(value));
}
function text(id: string, value: string) {
  $(id).querySelector("span")!.textContent = value;
}
function drawLoop() {
  const slots = $("slots");
  slots.replaceChildren();
  const size = Math.max(4, loop.length);
  for (let i = 0; i < size; i++) {
    const node = document.createElement("div");
    node.className = "slot";
    if (i < loop.length) {
      const { chord } = loop[i];
      const b = document.createElement("button");
      b.className = "saved";
      b.ariaLabel = "Play chord " + (i + 1) + (reveal ? " " + chord.name : "");
      b.innerHTML = reveal
        ? diagram(chord, true) + chord.name
        : "<span>0" + (i + 1) + "</span>" + stringsArt(chord, loop[i].mode);
      b.onclick = () => play([{ frets: chord.frets, target: b }]);
      const remove = document.createElement("button");
      remove.className = "remove";
      remove.ariaLabel = "Remove chord " + (i + 1);
      remove.innerHTML = '<i data-lucide="x"></i>';
      remove.onclick = () => {
        player.stop();
        loop.splice(i, 1);
        save();
        drawLoop();
      };
      node.append(b, remove);
    } else node.textContent = "0" + (i + 1);
    slots.append(node);
  }
  $("loop").disabled = $("context").disabled = !loop.length;
  document
    .querySelectorAll<HTMLButtonElement>(".add")
    .forEach((b) => (b.disabled = loop.length >= 8));
  slots.classList.toggle("open", reveal && loop.length > 0);
  pressed("context", lead && !!loop.length);
  createIcons({
    icons: {
      Mic,
      AudioLines,
      Eye,
      Play,
      Undo2,
      Shuffle,
      Repeat,
      StepForward,
      Plus,
      X,
    },
  });
}
function draw() {
  pressed("top", round.mode === "top");
  pressed("bass", round.mode === "bass");
  $("lower").disabled = round.pitch <= range[round.mode][0];
  $("raise").disabled = round.pitch >= range[round.mode][1];
  $("undo").disabled = !history.length;
  pressed("reveal", reveal);
  text("reveal", reveal ? "Hide chords" : "Show chords");
  $("note").innerHTML = reveal
    ? label(round.pitch)
    : '<i data-lucide="audio-lines"></i>';
  pads.forEach((b, i) => {
    const c = round.pair[i];
    b.querySelector(".drawing")!.innerHTML = reveal
      ? diagram(c)
      : stringsArt(c, round.mode);
    b.querySelector(".caption")!.textContent = reveal ? c.name : "";
    b.ariaLabel = "Play " + (i ? "B" : "A") + (reveal ? " " + c.name : "");
  });
  document.body.classList.toggle("revealed", reveal);
  drawLoop();
}
let activity = "";
player.onStop = () => {
  activity = "";
  pressed("loop", false);
  text("both", "Play both");
  text("loop", "Loop");
};
function play(hits: Hit[], repeat = false, both = false) {
  if (busy) return;
  player.play(hits, step(), repeat).catch(() => {
    player.stop();
    status.textContent =
      "Could not play. Check the audio output and try again.";
  });
  if (repeat) {
    activity = "loop";
    pressed("loop", true);
    text("loop", "Stop");
  }
  if (both) {
    activity = "both";
    text("both", "Stop");
  }
}
function savedHits() {
  return loop.map(({ chord }, i) => ({
    frets: chord.frets,
    target: $("slots").children[i].firstElementChild as HTMLElement,
  }));
}
function preview(...ids: number[]) {
  const before = lead ? savedHits().slice(-1) : [];
  play(
    ids.flatMap((i) => [
      ...before,
      { frets: round.pair[i].frets, target: pads[i] },
    ]),
    false,
    ids.length === 2,
  );
}
function fixed() {
  play([{ frets: single(round.pair[0], round.pitch), target: $("note") }]);
}
function change(next: Round) {
  if (busy) return;
  player.stop();
  status.textContent = "";
  history.push(round);
  if (history.length > 60) history.shift();
  round = next;
  draw();
}
function move(pitch: number, mode = round.mode) {
  change(start(pitch, mode));
  fixed();
}
for (const i of [0, 1] as const) {
  pads[i].onclick = () => preview(i);
  choices[i].querySelector<HTMLButtonElement>(".closer")!.onclick = () => {
    change(closer(round, i));
    preview(i, 1 - i);
  };
  choices[i].querySelector<HTMLButtonElement>(".add")!.onclick = () => {
    if (loop.length >= 8 || busy) return;
    player.stop();
    loop.push({ mode: round.mode, chord: round.pair[i] });
    save();
    drawLoop();
    play(savedHits().slice(-1));
  };
}
$("neither").onclick = () => {
  change(start(round.pitch, round.mode, round.seen));
  preview(0, 1);
};
$("both").onclick = () => (activity === "both" ? player.stop() : preview(0, 1));
$("undo").onclick = () => {
  if (!history.length || busy) return;
  player.stop();
  round = history.pop()!;
  status.textContent = "";
  draw();
};
$("note").onclick = fixed;
$("raise").onclick = () => move(round.pitch + 1);
$("lower").onclick = () => move(round.pitch - 1);
for (const mode of ["top", "bass"] as const)
  $(mode).onclick = () =>
    mode === round.mode ? fixed() : move(round.pitch, mode);
$("reveal").onclick = () => {
  player.stop();
  reveal = !reveal;
  draw();
};
$("loop").onclick = () =>
  activity === "loop" ? player.stop() : play(savedHits(), true);
$("context").onclick = () => {
  lead = !lead;
  pressed("context", lead);
};
tempo.oninput = () => {
  $("bpm").textContent = tempo.value + " bpm";
};
tempo.onchange = () => {
  if (activity === "loop") play(savedHits(), true);
};
$("hum").onclick = async () => {
  if (busy) {
    busy.abort();
    return;
  }
  player.stop();
  void player.unlock().catch(() => {});
  const controller = (busy = new AbortController());
  status.textContent = "Allow microphone access. Audio stays in this tab.";
  $("hum").classList.add("recording");
  text("hum", "Cancel");
  const controls = [
    ...document.querySelectorAll<HTMLElement>(
      "header .pitch,.mode,.screen,footer",
    ),
  ];
  controls.forEach((el) => (el.inert = true));
  try {
    const key = await hum(controller.signal, () => {
      status.textContent = "Hum one steady note for two seconds…";
    });
    if (controller.signal.aborted) return;
    busy = undefined;
    move(key);
    if (register(key, round.mode) !== key)
      status.textContent = "Same note, shifted by octaves to fit the guitar.";
  } catch (e) {
    status.textContent = controller.signal.aborted
      ? ""
      : e instanceof DOMException
        ? "Microphone unavailable. Try the − and + buttons."
        : String((e as Error).message);
  } finally {
    controls.forEach((el) => (el.inert = false));
    busy = undefined;
    $("hum").classList.remove("recording");
    text("hum", "Hum a note");
  }
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    busy?.abort();
    player.stop();
    return;
  }
  if (busy || e.metaKey || e.altKey || e.ctrlKey || e.repeat) return;
  if (e.key.toLowerCase() === "a") preview(0);
  if (e.key.toLowerCase() === "b") preview(1);
});
window.addEventListener("pagehide", () => {
  busy?.abort();
  player.stop();
});
draw();
