import type { Rig } from "./amp/audio.ts";
import { type Guitar, defaultGuitar, learnGain } from "./midi/touch.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(s: string) =>
  document.querySelector<T>(s)!;
const storeKey = "guitars-v1";
const params = ["gainDb", "sensitivity", "threshold"] as const;
function restore(): { list: Guitar[]; selected: number } {
  try {
    const state = JSON.parse(localStorage.getItem(storeKey) ?? "null");
    if (
      Array.isArray(state?.list) &&
      state.list.every(
        (g: Guitar) =>
          typeof g.name === "string" &&
          params.every((k) => Number.isFinite(g[k])) &&
          Math.abs(g.gainDb) <= 24,
      ) &&
      Number.isInteger(state.selected) &&
      state.list[state.selected]
    )
      return state;
  } catch {}
  return { list: [defaultGuitar()], selected: 0 };
}

export function profiles(rig: Rig) {
  let saved = restore();
  let draft = structuredClone(saved);
  const modal = $<HTMLDialogElement>("#profiles"),
    guitars = $<HTMLSelectElement>("#guitars");
  const name = $<HTMLInputElement>("#guitar-name"),
    level = $<HTMLMeterElement>("#level"),
    learn = $("#learn");
  const message = $("#instructions");
  let learning: number | undefined,
    peaks: number[] = [];
  const current = () => draft.list[draft.selected];
  function apply() {
    for (const k of params) {
      const input = $<HTMLInputElement>("#" + k);
      input.value = String(current()[k]);
      input.parentElement!.querySelector("output")!.value =
        input.value + (k === "gainDb" ? " dB" : "%");
    }
    rig.configure(current());
  }
  function stopLearn() {
    clearInterval(learning);
    learning = undefined;
    learn.disabled = !rig.connected;
    $("#save-guitar").disabled = false;
    learn.textContent = "Calibrate";
  }
  function show() {
    stopLearn();
    message.textContent = rig.connected
      ? "Play your hardest notes during calibration."
      : "Connect a guitar to calibrate its input level.";
    guitars.replaceChildren(
      ...draft.list.map((g, i) => new Option(g.name, String(i))),
    );
    guitars.selectedIndex = draft.selected;
    name.value = current().name;
    apply();
  }
  for (const k of params) {
    const input = $<HTMLInputElement>("#" + k);
    input.oninput = () => {
      current()[k] = Number(input.value);
      apply();
    };
  }
  name.oninput = () => {
    current().name = name.value;
    guitars.options[draft.selected].textContent = name.value;
  };
  guitars.onchange = () => {
    draft.selected = guitars.selectedIndex;
    show();
  };
  $("#add-guitar").onclick = () => {
    draft.selected = draft.list.length;
    draft.list.push(defaultGuitar("Guitar " + (draft.selected + 1)));
    show();
    name.select();
  };
  rig.onPeak = (peak) => {
    level.value = Math.max(level.value * 0.88, Math.sqrt(peak));
    if (learning !== undefined) peaks.push(peak);
  };
  learn.onclick = () => {
    peaks = [];
    const start = performance.now();
    message.textContent = "Play a few hard notes now.";
    learn.disabled = true;
    $("#save-guitar").disabled = true;
    learn.textContent = "4 s";
    learning = window.setInterval(() => {
      const left = Math.ceil(4 - (performance.now() - start) / 1000);
      if (left > 0) {
        learn.textContent = left + " s";
        return;
      }
      stopLearn();
      try {
        current().gainDb = learnGain(peaks);
        apply();
        message.textContent = "Level set. Try soft and hard notes.";
      } catch (e) {
        message.textContent = (e as Error).message;
      }
    }, 100);
  };
  $("#touch").onclick = () => {
    draft = structuredClone(saved);
    show();
    level.value = 0;
    rig.monitor(rig.connected);
    modal.showModal();
  };
  modal.onclose = () => {
    stopLearn();
    rig.monitor(false);
    rig.configure(saved.list[saved.selected]);
  };
  $("#profiles form").onsubmit = (e) => {
    e.preventDefault();
    if (!current().name.trim()) {
      name.focus();
      return;
    }
    saved = structuredClone(draft);
    try {
      localStorage.setItem(storeKey, JSON.stringify(saved));
    } catch {
      $("#error").textContent = "Guitar profiles will last until you reload.";
    }
    $("#touch").title = "Guitar profiles · " + current().name;
    modal.close();
  };
  rig.configure(current());
  $("#touch").title = "Guitar profiles · " + current().name;
}
