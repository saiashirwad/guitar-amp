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
  for (const id of ["solo", "poly"])
    $("#" + id).onclick = () => {
      if (engine.solo === (id === "solo")) return;
      engine.solo = id === "solo";
      $("#solo").setAttribute("aria-pressed", String(engine.solo));
      $("#poly").setAttribute("aria-pressed", String(!engine.solo));
    };
  const dialog = $<HTMLDialogElement>("#outputs"),
    out = $<HTMLSelectElement>("#output"),
    range = $<HTMLSelectElement>("#bend-range");
  let devices: MIDIOutput[] = [],
    id = "";
  function portInfo() {
    $("#range-label").hidden = !out.value;
    $("#port-info").textContent = out.value
      ? "Channels 1–8 · Match the bend range on your instrument."
      : devices.length
        ? ""
        : "No MIDI outputs detected.";
    range.value =
      out.value && out.value === id ? String(engine.snapshot().bendRange) : "2";
  }
  out.onchange = portInfo;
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
      portInfo();
      dialog.showModal();
    } catch (e) {
      $("#error").textContent = String(e);
    }
  };
  $("#outputs form").onsubmit = (e) => {
    e.preventDefault();
    const port = devices.find((p) => p.id === out.value);
    id = port?.id ?? "";
    engine.setPort(port, Number(range.value));
    $("#ports").textContent = port ? "MIDI out ●" : "MIDI out";
    dialog.close();
  };
}
