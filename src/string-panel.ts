import type { Rig } from "./amp/audio.ts";
import type { Guitar } from "./midi/touch.ts";
import { label } from "./midi/notes.ts";
import { tunings, tuningName, standard } from "./midi/setup.ts";
import { OpenStringTuner } from "./midi/tuner.ts";
import { StringLesson } from "./midi/string-lesson.ts";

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
    learn = byId("learn-strings"),
    status = byId("pluck");
  let running = false;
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
  let learned: number[] = [];
  let lesson: StringLesson | undefined;
  let timeout: number | undefined;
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
    resting = s.stiffness
      ? "Strings learned · " + s.open.map((m) => label(m + s.capo)).join(" ")
      : rig.connected
        ? "Pluck an open string to check tuning."
        : "Connect a guitar to learn its strings.";
    status.textContent = resting;
    learn.disabled = !rig.connected;
    learn.textContent = s.stiffness ? "Relearn strings" : "Learn strings";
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
  function stop() {
    if (!running) return;
    running = false;
    clearTimeout(timeout);
    lesson = undefined;
    learned = [];
    monitor(true);
    for (const id of ["save-guitar", "guitars", "add-guitar", "touch-tab"])
      byId(id).disabled = false;
    byId<HTMLFieldSetElement>("setup-fields").disabled = false;
    draw();
  }
  function prompt(error = "") {
    const { open, capo } = setup();
    status.textContent =
      error ||
      "Pluck string " +
        (open.length - learned.length) +
        " · " +
        label(open[learned.length] + capo) +
        "　" +
        learned.length +
        "/" +
        open.length;
    Array.from(strings.children).forEach((row, i) => {
      row.classList.toggle("learned", i < learned.length);
      row.classList.toggle("listening", i === learned.length);
    });
    clearTimeout(timeout);
    timeout = window.setTimeout(() => {
      stop();
      status.textContent = resting =
        "No clear input. Check the channel and try again.";
    }, 30000);
  }
  learn.onclick = () => {
    if (running) return stop();
    if (!rig.connected) return;
    clearReading();
    running = true;
    for (const id of ["save-guitar", "guitars", "add-guitar", "touch-tab"])
      byId(id).disabled = true;
    byId<HTMLFieldSetElement>("setup-fields").disabled = true;
    learn.textContent = "Stop";
    rig.monitor(true, true);
    prompt();
  };
  return {
    draw,
    stop,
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
    get running() {
      return running;
    },
    push(block: Float32Array, rate: number) {
      if (!running) return;
      lesson ??= new StringLesson(rate);
      const s = setup(),
        midi = s.open[learned.length] + s.capo;
      const pluck = lesson.push(block, midi);
      if (!pluck) return;
      if ("error" in pluck) {
        prompt(pluck.error + " · " + label(midi));
        return;
      }
      learned.push(pluck.stiffness);
      if (learned.length === s.open.length) {
        s.stiffness = learned;
        stop();
        apply();
        status.textContent = resting =
          "All strings learned. Save to keep this setup.";
      } else prompt();
    },
  };
}
