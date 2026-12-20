import { sessions } from "./sessions/panel.ts";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/silkscreen/latin-400.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import {
  createIcons,
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Bookmark,
  Play,
  Square,
  Volume2,
  VolumeX,
  SlidersHorizontal,
} from "lucide";
import { Rig } from "./amp/audio.ts";
import { controlLabels, controls, presets, type Tone } from "./amp/presets.ts";
import { transport } from "./transport.ts";

import { instruments } from "./midi/bank.ts";
import { profiles } from "./profiles.ts";
import { midiPanel } from "./panel.ts";
import "./midi.css";
import "./fret-display.css";
function icons() {
  createIcons({
    icons: {
      Cable,
      ChevronDown,
      ChevronLeft,
      ChevronRight,
      RotateCcw,
      Bookmark,
      Play,
      Square,
      Volume2,
      VolumeX,
      SlidersHorizontal,
    },
  });
}
const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
function readTones(): Tone[] {
  try {
    const stored = JSON.parse(localStorage.getItem("tones-v1") ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter(
      (t) =>
        typeof t?.name === "string" &&
        controls.every((key) => Number.isFinite(t.knobs?.[key])) &&
        ["trimDb", "tight", "mids", "focus", "cutoff", "echo", "bias"].every(
          (key) => Number.isFinite(t.voice?.[key]),
        ),
    );
  } catch {
    // Sandboxed previews and privacy settings can deny access to storage.
    return [];
  }
}
const saved = readTones();
const tones = [...presets, ...saved];
let index = 0,
  instrument = 0,
  isMidi = false;
function current() {
  return isMidi ? instrument : index;
}
function options() {
  return isMidi ? instruments : tones.map((t) => t.name);
}

const rig = new Rig(structuredClone(tones[0]));
const menu = $("#menu");
function showMenu(open: boolean) {
  menu.hidden = !open;
  $("#choose").setAttribute("aria-expanded", String(open));
  menu.replaceChildren(
    ...options().map((title, i) => {
      const b = document.createElement("button");
      b.textContent = title;
      b.classList.toggle("selected", current() === i);
      b.onclick = () => select(i);
      return b;
    }),
  );
}
$("#choose").onclick = () => showMenu(!!menu.hidden);
document.addEventListener("click", (e) => {
  if (!menu.hidden && !(e.target as Element).closest(".choose"))
    showMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") showMenu(false);
});
$("#prev").onclick = () => select(current() - 1);
$("#next").onclick = () => select(current() + 1);
$("#reset").onclick = () => select(index);
const store = $<HTMLDialogElement>("#store");
const name = $<HTMLInputElement>("#store input");
$("#save").onclick = () => {
  name.value = tones[index].name + " copy";
  store.showModal();
  name.select();
};
$("#store form").onsubmit = (e) => {
  e.preventDefault();
  if (!name.value.trim()) return;
  const tone = { ...rig.tone, name: name.value.trim() };
  tones.push(tone);
  try {
    localStorage.setItem(
      "tones-v1",
      JSON.stringify(tones.slice(presets.length)),
    );
  } catch {
    $("#error").textContent =
      "Storage unavailable. This tone will last until you close or reload the page.";
  }
  select(tones.length - 1);
  store.close();
};
document
  .querySelectorAll<HTMLButtonElement>("footer button[type=button]")
  .forEach((b) => (b.onclick = () => b.closest("dialog")!.close()));

const dials = controls.map((key, position) => {
  const el = document.createElement("label");
  el.innerHTML = `<div class="dial"><div class="scale"></div><div class="arc"></div><div class="cap"></div><input aria-label="${key}" type="range"></div><b>${key}</b><output></output>`;
  $("#knobs").append(el);
  const slider = el.querySelector("input")!;
  const draw = () => {
    const label = controlLabels(rig.tone)[position];
    slider.ariaLabel = label;
    el.querySelector("b")!.textContent = label;
    const value = rig.tone.knobs[key];
    slider.value = String(value);
    el.style.setProperty("--angle", value * 2.7 + "deg");
    el.querySelector("output")!.value = slider.value;
  };
  function change(value: number) {
    rig.tone.knobs[key] = Math.round(Math.min(100, Math.max(0, value)));
    rig.setTone(rig.tone);
    draw();
  }
  slider.oninput = () => change(+slider.value);
  slider.onpointerdown = (e) => {
    e.preventDefault();
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(e.pointerId);
    const from = +slider.value;
    slider.onpointermove = (p) =>
      change(
        from +
          (e.clientY - p.clientY + (p.clientX - e.clientX) * 0.55) *
            (p.shiftKey ? 0.15 : 0.65),
      );
  };
  slider.onlostpointercapture = () => (slider.onpointermove = null);
  slider.ondblclick = () => change(tones[index].knobs[key]);
  slider.onwheel = (e) => {
    e.preventDefault();
    change(+slider.value - Math.sign(e.deltaY));
  };
  return draw;
});
function display() {
  const names = options();
  $("#number").textContent =
    (isMidi ? "MIDI " : "TONE ") +
    String(current() + 1).padStart(2, "0") +
    " / " +
    String(names.length).padStart(2, "0");
  $("#choose span").textContent = names[current()];
  $("#prev").ariaLabel = isMidi ? "Previous instrument" : "Previous tone";
  $("#next").ariaLabel = isMidi ? "Next instrument" : "Next tone";
  showMenu(false);
}
function select(i: number) {
  if (isMidi) {
    instrument = (i + instruments.length) % instruments.length;
    rig.midi.select(instrument);
  } else {
    index = (i + tones.length) % tones.length;
    rig.setTone(structuredClone(tones[index]));
    dials.forEach((draw) => draw());
  }
  display();
}
select(0);
midiPanel(rig);
profiles(rig);
sessions(rig);
transport(rig, icons, (enabled) => {
  isMidi = enabled;
  document.body.classList.toggle("midi", enabled);
  rig.setMidi(enabled);
  display();
});
icons();
function followLink() {
  if (location.hash === "#midi") $("#midi").click();
  if (location.hash === "#metal") {
    $("#amp").click();
    select(tones.findIndex((t) => t.name === "Hetfield Thrash"));
  }
}
window.addEventListener("hashchange", followLink);
followLink();
document.body.classList.add("ready");
