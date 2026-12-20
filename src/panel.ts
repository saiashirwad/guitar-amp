import { fretDisplay } from "./fret-display.ts";
import type { Rig } from "./amp/audio.ts";
import type { PitchMode } from "./midi/notes.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export function midiPanel(rig: Rig) {
  const engine = rig.midi;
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
  fretDisplay(rig);
  for (const id of ["solo", "poly"])
    $("#" + id).onclick = () => {
      if (engine.solo === (id === "solo")) return;
      engine.solo = id === "solo";
      $("#solo").setAttribute("aria-pressed", String(engine.solo));
      $("#poly").setAttribute("aria-pressed", String(!engine.solo));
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
