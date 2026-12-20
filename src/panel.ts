import { fretDisplay } from "./fret-display.ts";
import type { Rig } from "./amp/audio.ts";
import { hz, label, type PitchMode } from "./midi/notes.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export function midiPanel(rig: Rig) {
  const engine = rig.midi;
  const color = $<HTMLInputElement>("#color"),
    space = $<HTMLInputElement>("#space");
  color.oninput = space.oninput = () =>
    engine.color(+color.value / 100, +space.value / 100);

  let mode: PitchMode = "bend",
    shift = 0;
  const modes = ["snap", "bend", "exact"] as const;
  function settings() {
    for (const id of modes)
      $("#" + id).setAttribute("aria-pressed", String(mode === id));
    $("#shift").textContent = (shift > 0 ? "+" : "") + shift + " st";
    $("#lower").disabled = shift <= -24;
    $("#raise").disabled = shift >= 24;
    engine.settings(mode, shift);
  }
  for (const id of modes)
    $("#" + id).onclick = () => {
      mode = id;
      settings();
    };
  $("#lower").onclick = () => {
    shift--;
    settings();
  };
  $("#raise").onclick = () => {
    shift++;
    settings();
  };
  $("#shift").onclick = () => {
    shift = 0;
    settings();
  };
  const cards = Array.from({ length: 8 }, () => {
    const card = document.createElement("div");
    card.innerHTML = "<b>–</b><small></small>";
    $("#pitches").append(card);
    return card;
  });
  fretDisplay(rig);
  const keys = new Map<number, HTMLButtonElement>();
  let white = 0;
  for (let n = 36; n <= 84; n++) {
    const key = document.createElement("button");
    const black = label(n).includes("♯");
    key.className = black ? "black" : "white";
    if (black) key.style.left = (white / 29) * 100 + "%";
    else white++;
    key.ariaLabel = label(n);
    if (n % 12 === 0) key.textContent = label(n);
    let releaseTimer: number | undefined;
    let pressed = false;
    let started = 0;
    let pending: Promise<void> | undefined;
    function press() {
      pressed = true;
      clearTimeout(releaseTimer);
      pending = rig
        .start()
        .then(() => {
          started = performance.now();
          engine.key(n, true);
        })
        .catch((err) => {
          $("#error").textContent = err.message;
        });
    }
    async function release() {
      pressed = false;
      await pending;
      if (!pressed)
        releaseTimer = window.setTimeout(
          () => engine.key(n, false),
          Math.max(0, 110 - (performance.now() - started)),
        );
    }
    key.onpointerdown = (e) => {
      e.preventDefault();
      key.setPointerCapture(e.pointerId);
      press();
    };
    key.onlostpointercapture = release;
    key.onkeydown = (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
        e.preventDefault();
        press();
      }
    };
    key.onkeyup = key.onblur = release;
    keys.set(n, key);
    $("#keyboard").append(key);
  }
  let previous = "";
  engine.onNotes = (_, played) => {
    const ordered = [...played].sort((a, b) => a.midi - b.midi);
    const pitches = ordered.map((p) => p.midi);
    cards.forEach((el, i) =>
      el.style.setProperty(
        "--velocity",
        Math.round((ordered[i]?.velocity ?? 0) * 100) + "%",
      ),
    );
    const signature = pitches.map((p) => p.toFixed(3)).join(",");
    if (signature === previous) return;
    previous = signature;
    for (const key of keys.values()) key.classList.remove("held");
    cards.forEach((el, i) => {
      const p = pitches[i];
      el.classList.toggle("active", p !== undefined);
      el.children[0].textContent = p === undefined ? "–" : label(p);
      el.children[1].textContent =
        p === undefined ? "" : hz(p).toFixed(1) + " Hz";
      keys.get(Math.round(p))?.classList.add("held");
    });
  };
  $("#poly").onclick = () => {
    engine.solo = !engine.solo;
    $("#poly").textContent = engine.solo ? "Solo" : "Poly";
    $("#poly").setAttribute("aria-pressed", String(engine.solo));
  };
  const dialog = $<HTMLDialogElement>("#outputs"),
    out = $<HTMLSelectElement>("#output");
  let devices: MIDIOutput[] = [],
    id = "";
  function disconnected() {
    id = "";
    $("#ports").textContent = "MIDI out";
    $("#error").textContent = "MIDI output disconnected.";
  }
  engine.onDisconnect = disconnected;
  $("#ports").onclick = async () => {
    try {
      if (!navigator.requestMIDIAccess)
        throw Error("This browser does not support external MIDI. Try Chrome.");
      const access = await navigator.requestMIDIAccess();
      devices = Array.from(access.outputs.values());
      out.replaceChildren(
        new Option("Internal only", ""),
        ...devices.map((p) => new Option(p.name || p.id, p.id)),
      );
      out.value = id;
      $("#port-info").textContent = devices.length
        ? "Channels 1–8 · ±2 semitone bend range"
        : "No MIDI outputs detected.";
      dialog.showModal();
    } catch (e) {
      $("#error").textContent = String(e);
    }
  };
  $("#outputs form").onsubmit = (e) => {
    e.preventDefault();
    const port = devices.find((p) => p.id === out.value);
    id = port?.id ?? "";
    engine.setPort(port);
    $("#ports").textContent = port ? "MIDI out ●" : "MIDI out";
    dialog.close();
  };
}
