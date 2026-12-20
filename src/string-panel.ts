import type { Rig } from "./amp/audio.ts";
import type { Guitar } from "./midi/touch.ts";
import { label } from "./midi/notes.ts";
import { tunings, tuningName, standard } from "./midi/setup.ts";
import { OpenStringTuner } from "./midi/tuner.ts";

const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
export function stringPanel(
  rig: Rig,
  current: () => Guitar,
  apply: () => void,
) {
  const tuning = byId<HTMLSelectElement>("tuning"),
    count = byId<HTMLSelectElement>("string-count"),
    capo = byId<HTMLSelectElement>("capo"),
    frets = byId<HTMLSelectElement>("fret-count"),
    pickup = byId<HTMLSelectElement>("pickup");
  const strings = byId("open-strings"),
    status = byId("pluck");
  let tuner: OpenStringTuner | undefined;
  let resting = "";
  let holdUntil = 0;
  function clearReading() {
    tuner = undefined;
    strings.querySelector(".tuning")?.classList.remove("tuning");
    status.textContent = resting;
  }
  function monitor(visible: boolean) {
    clearReading();
    rig.monitor(rig.connected, visible && rig.connected);
  }
  function setup() {
    return (current().setup ??= standard());
  }
  for (const name of [...Object.keys(tunings), "Custom"])
    tuning.add(new Option(name, name));
  function range(el: HTMLSelectElement, min: number, max: number) {
    for (let n = min; n <= max; n++) el.add(new Option(String(n), String(n)));
  }
  range(count, 6, 8);
  range(capo, 0, 12);
  range(frets, 18, 30);
  function draw() {
    const s = setup();
    count.value = String(s.open.length);
    capo.value = String(s.capo);
    frets.value = String(s.frets);
    pickup.value = current().pickup ?? "";
    tuning.value = tuningName(s);
    strings.replaceChildren(
      ...s.open.map((key, i) => {
        const row = document.createElement("label"),
          select = document.createElement("select");
        row.textContent = "S" + (s.open.length - i);
        select.ariaLabel = "String " + (s.open.length - i) + " open note";
        for (let m = 28; m <= 76; m++)
          select.add(new Option(label(m), String(m)));
        select.value = String(key);
        select.onchange = () => {
          s.open[i] = +select.value;
          change();
        };
        row.append(select);
        return row;
      }),
    );
    tuner = undefined;
    resting = rig.connected
      ? "Pluck an open string to check tuning."
      : s.open.map((m) => label(m + s.capo)).join(" ");
    status.textContent = resting;
  }
  function change() {
    delete setup().stiffness;
    draw();
    apply();
  }
  tuning.onchange = () => {
    const notes = tunings[tuning.value as keyof typeof tunings];
    if (notes) {
      setup().open = [...notes];
      change();
    } else strings.querySelector("select")?.focus();
  };
  count.onchange = () => {
    const notes = setup().open;
    while (notes.length < +count.value)
      notes.unshift(Math.max(28, notes[0] - 5));
    while (notes.length > +count.value) notes.shift();
    change();
  };
  capo.onchange = () => {
    setup().capo = +capo.value;
    change();
  };
  frets.onchange = () => {
    setup().frets = +frets.value;
    apply();
  };
  pickup.onchange = () => {
    current().pickup = pickup.value;
    change();
  };
  return {
    draw,
    monitor,
    tune(block: Float32Array, rate: number) {
      tuner ??= new OpenStringTuner(rate, setup());
      const reading = tuner.push(block);
      if (reading === undefined) return;
      // Keep short plucks legible through a brief mute.
      if (reading) holdUntil = performance.now() + 1200;
      else if (performance.now() < holdUntil) return;
      const active = reading ? setup().open.length - reading.string : -1;
      Array.from(strings.children).forEach((row, i) =>
        row.classList.toggle("tuning", i === active),
      );
      if (!reading) {
        if (status.textContent !== resting) status.textContent = resting;
        return;
      }
      const { string, target, cents } = reading;
      const deviation =
        Math.abs(cents) <= 3
          ? "In tune"
          : Math.abs(cents) + "¢ " + (cents < 0 ? "flat" : "sharp");
      const message = "S" + string + " · " + label(target) + " · " + deviation;
      if (status.textContent !== message) status.textContent = message;
    },
  };
}
