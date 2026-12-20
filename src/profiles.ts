import { stringPanel } from "./string-panel.ts";
import { standard, tuningName, validSetup } from "./midi/setup.ts";
import type { Rig } from "./amp/audio.ts";
import { calibrate, duration, stages } from "./midi/calibration.ts";
import { label } from "./midi/notes.ts";
import { type Guitar, defaultGuitar, withFourths } from "./midi/touch.ts";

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
          (!g.setup || validSetup(g.setup)) &&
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
  const url = new URL(location.href);
  if (url.searchParams.get("tuning") === "fourths") {
    saved = withFourths(saved);
  }
  let draft = structuredClone(saved);
  const modal = $<HTMLDialogElement>("#profiles"),
    guitars = $<HTMLSelectElement>("#guitars");
  const name = $<HTMLInputElement>("#guitar-name"),
    level = $<HTMLMeterElement>("#level"),
    learn = $("#learn");
  const message = $("#instructions");
  let learning: number | undefined,
    samples: Float32Array | undefined,
    position = 0;
  const current = () => draft.list[draft.selected];
  function apply() {
    for (const k of params) {
      const input = $<HTMLInputElement>("#" + k);
      input.value = String(current()[k]);
      input.parentElement!.querySelector("output")!.value =
        input.value + (k === "gainDb" ? " dB" : "%");
    }
    configure(current());
  }
  function configure(guitar: Guitar) {
    const setup = guitar.setup ?? standard();
    $("#setup span").textContent =
      tuningName(setup) + (setup.capo ? " · capo " + setup.capo : "");
    rig.configure(guitar);
  }
  const strings = stringPanel(rig, current, apply);
  function page(stringsVisible: boolean) {
    if (learning !== undefined) return;
    $("#touch-pane").hidden = $("#learn").hidden = stringsVisible;
    $("#strings-pane").hidden = !stringsVisible;
    if (modal.open) strings.monitor(stringsVisible);
    $("#touch-tab").setAttribute("aria-pressed", String(!stringsVisible));
    $("#strings-tab").setAttribute("aria-pressed", String(stringsVisible));
  }
  $("#touch-tab").onclick = () => page(false);
  $("#strings-tab").onclick = () => page(true);
  function stopLearn() {
    if (learning !== undefined) rig.monitor(rig.connected);
    clearTimeout(learning);
    samples = undefined;
    position = 0;
    learning = undefined;
    learn.disabled = !rig.connected;
    $("#add-guitar").disabled = guitars.disabled = false;
    $("#save-guitar").disabled = false;
    $("#strings-tab").disabled = false;
    learn.textContent = "Calibrate";
  }
  function show() {
    stopLearn();
    strings.draw();
    const pitches = current().calibration?.pitches;
    message.textContent = Array.isArray(pitches)
      ? "Calibrated · " + pitches.map(label).join(" ")
      : rig.connected
        ? "8 seconds · Mute, then pick softly, then hard."
        : "Connect a guitar to calibrate.";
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
  rig.onPeak = (peak, block, rate) => {
    level.value = Math.max(level.value * 0.88, Math.sqrt(peak));
    if (block && modal.open && !$("#strings-pane").hidden)
      return strings.tune(block, rate);
    if (!block || learning === undefined) return;
    samples ??= new Float32Array(rate * duration);
    const count = Math.min(samples.length - position, block.length);
    samples.set(block.subarray(0, count), position);
    position += count;
    const seconds = position / rate;
    const stage = stages.find((s) => seconds < s.end);
    if (stage) {
      if (message.textContent !== stage.prompt)
        message.textContent = stage.prompt;
      learn.textContent = Math.ceil(stage.end - seconds) + " s";
      return;
    }
    const recording = samples;
    stopLearn();
    try {
      const settings = calibrate(recording, rate, current().setup);
      Object.assign(current(), settings);
      apply();
      message.textContent =
        "Detected " +
        settings.calibration.pitches.map(label).join(" ") +
        " · Try it, then save.";
    } catch (e) {
      message.textContent = (e as Error).message;
    }
  };
  learn.onclick = () => {
    message.textContent = stages[0].prompt;
    learn.disabled = true;
    $("#strings-tab").disabled = true;
    $("#add-guitar").disabled = guitars.disabled = true;
    $("#save-guitar").disabled = true;
    learn.textContent = stages[0].end + " s";
    learning = window.setTimeout(
      () => {
        stopLearn();
        message.textContent = "Input interrupted. Reconnect and try again.";
      },
      (duration + 2) * 1000,
    );
    rig.monitor(true, true);
  };
  function open(tab: boolean) {
    page(tab);
    draft = structuredClone(saved);
    show();
    level.value = 0;
    strings.monitor(tab);
    modal.showModal();
  }
  $("#touch").onclick = () => open(false);
  $("#setup").onclick = () => open(true);
  modal.onclose = () => {
    stopLearn();
    rig.monitor(false);
    configure(saved.list[saved.selected]);
  };
  $("#profiles form").onsubmit = (e) => {
    e.preventDefault();
    if (learning !== undefined) return;
    if (!current().name.trim()) {
      name.focus();
      return;
    }
    saved = structuredClone(draft);
    try {
      localStorage.setItem(storeKey, JSON.stringify(saved));
      if (url.searchParams.get("tuning") === "fourths") {
        url.searchParams.delete("tuning");
        history.replaceState(history.state, "", url);
      }
    } catch {
      $("#error").textContent = "Guitar profiles will last until you reload.";
    }
    $("#touch").title = "Guitar profiles · " + current().name;
    modal.close();
  };
  configure(current());
  $("#touch").title = "Guitar profiles · " + current().name;
}
