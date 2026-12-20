import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { request } from "../sessions/take.ts";
import { Input } from "./input.ts";
import { type Clip, wave } from "./clip.ts";

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const device = $<HTMLSelectElement>("device"),
  enable = $("enable"),
  record = $("record"),
  channels = [
    ...document.querySelectorAll<HTMLButtonElement>("#channels button"),
  ],
  elapsed = $("elapsed"),
  info = $("info"),
  error = $("error"),
  player = $<HTMLAudioElement>("audio"),
  download = $<HTMLAnchorElement>("download"),
  name = $<HTMLInputElement>("name"),
  save = $("save"),
  status = $("status"),
  pair = $<HTMLFormElement>("pair"),
  code = $<HTMLInputElement>("code");
let input: Input | undefined,
  clip: Clip | undefined,
  channel = 0;
let recording = false,
  saving = false,
  saved = false,
  clipped = false;
let lastSignal = 0;
const levels = [0, 0];
const time = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
const db = (n: number) =>
  n > 0 ? (20 * Math.log10(n)).toFixed(1) + " dB" : "−∞ dB";
function report(e: unknown) {
  error.textContent = e instanceof Error ? e.message : String(e);
}
function select(i: number) {
  channel = i;
  lastSignal = performance.now();
  clipped = false;
  channels.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
}
channels.forEach((b, i) => (b.onclick = () => select(i)));
function meter(i: number, value: number) {
  const button = channels[i];
  levels[i] = Math.max(value, levels[i] * 0.79);
  const fraction = Math.min(1, Math.max(0, 1 + Math.log10(levels[i]) / 3));
  button.querySelector("i")!.style.transform = "scaleX(" + fraction + ")";
  const readout = button.querySelector(".db")!;
  const valueDb = db(levels[i]);
  if (readout.textContent !== valueDb) readout.textContent = valueDb;
  button.classList.toggle("hot", levels[i] >= 0.99);
}
function idle() {
  input?.close();
  input = undefined;
  recording = false;
  device.disabled = device.options.length === 1;
  enable.textContent = "Enable input";
  enable.disabled = false;
  record.disabled = true;
  record.textContent = "Record";
  $("format").textContent = "5 min max";
  elapsed.textContent = "0:00";
  document.body.classList.remove("recording");
  channels.forEach((b, i) => {
    b.disabled = true;
    b.hidden = false;
    levels[i] = 0;
    meter(i, 0);
  });
  info.textContent =
    "Choose an input and play a few notes to check the meters.";
}
async function connect(id: string) {
  idle();
  error.textContent = "";
  device.disabled = enable.disabled = true;
  info.textContent = "Waiting for audio input…";
  select(channel);
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("Audio input needs HTTPS and microphone access.");
    const source = (input = new Input({
      meter({ peaks, count, channels: available }) {
        if (!available) return;
        if (!recording && channel >= available) select(0);
        channels.forEach((b, i) => {
          b.hidden = i >= available;
          b.disabled = recording || b.hidden;
          meter(i, peaks[i]);
        });
        if (!recording) record.disabled = false;
        if (peaks[channel] > 0.0001) lastSignal = performance.now();
        if (peaks[channel] >= 0.99) clipped = true;
        const text =
          performance.now() - lastSignal > 2600
            ? "No signal. Check the input and channel."
            : clipped
              ? "Peak near clipping. Lower the input level."
              : recording
                ? "Recording locally. Stop to review."
                : "Only the selected channel will be recorded.";
        if (info.textContent !== text) info.textContent = text;
        if (recording) {
          const t = time(count / source.rate);
          if (elapsed.textContent !== t) elapsed.textContent = t;
        }
      },
      finish: review,
      closed(message) {
        idle();
        report(message);
      },
    }));
    const { devices, selected, label, settings } = await source.open(id);
    device.replaceChildren(
      ...devices.map(
        (d, i) => new Option(d.label || "Input " + (i + 1), d.deviceId),
      ),
    );
    if (!devices.some((d) => d.deviceId === selected))
      device.add(new Option(label || "Default input", selected));
    device.value = selected;
    enable.disabled = false;
    device.disabled = devices.length <= 1;
    enable.textContent = "Disconnect";
    $("format").textContent = source.rate / 1000 + " kHz · 5 min max";
    if (
      settings.echoCancellation ||
      settings.autoGainControl ||
      settings.noiseSuppression
    )
      report("Browser audio processing is still active on this device.");
  } catch (e) {
    idle();
    report(e);
  }
}
enable.onclick = () => (input ? idle() : void connect(device.value));
device.onchange = () => void connect(device.value);
record.onclick = () => {
  if (!input) return;
  if (recording) {
    record.disabled = true;
    input.stop();
  } else {
    recording = true;
    clipped = false;
    device.disabled = enable.disabled = true;
    for (const b of channels) b.disabled = true;
    document.body.classList.add("recording");
    record.textContent = "Stop";
    input.record(channel);
  }
};
function review(take: Clip, interrupted: boolean) {
  recording = false;
  input = undefined;
  clip = take;
  saved = false;
  error.textContent = "";
  $("source").hidden = $("transport").hidden = true;
  $("review").hidden = false;
  document.body.classList.remove("recording");
  name.value = "";
  name.disabled = false;
  const length = take.samples.size / 4 / take.rate;
  $("stats").textContent = time(length) + " · " + db(take.peak) + " peak";
  const url = URL.createObjectURL(wave(take.samples, take.rate));
  player.src = url;
  download.href = url;
  download.download =
    "guitar-" + new Date().toISOString().replaceAll(":", "-") + ".wav";
  status.textContent = "Stored in this tab until you save or download.";
  save.textContent = "Save to Zo";
  save.disabled = false;
  save.hidden = false;
  if (interrupted) report("Input interrupted. Review the partial take.");
  else if (take.peak < 0.0001)
    report("No signal detected. Check the input and channel.");
  else if (take.peak >= 0.99)
    report("Peak near clipping. Try a lower input level.");
}
async function upload() {
  if (!clip || saving || saved) return;
  saving = true;
  save.disabled = $("new").disabled = name.disabled = true;
  pair.querySelector("button")!.disabled = true;
  error.textContent = "";
  try {
    if (!pair.hidden) {
      await request("pair", { code: code.value.trim() });
      code.value = "";
      pair.hidden = true;
      save.hidden = false;
    }
    status.textContent = "Saving to Zo…";
    await clip.save(
      name.value,
      import.meta.env.VITE_SOURCE_REVISION,
      (fraction) => {
        status.textContent =
          "Saving to Zo · " + Math.floor(fraction * 100) + "%";
      },
    );
    saved = true;
    save.textContent = "Saved";
    status.textContent =
      "Saved privately on Zo. You can delete this take in Sessions.";
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Pair this browser")) {
      if (!pair.hidden) report("Check the pairing code and try again.");
      pair.hidden = false;
      save.hidden = true;
      code.focus();
      status.textContent = "Pair this browser to access your private sessions.";
    } else {
      report(e);
      save.textContent = "Retry save";
      status.textContent =
        "Your take is still here. Retry or download the WAV.";
    }
  } finally {
    saving = false;
    save.disabled = saved;
    $("new").disabled = false;
    name.disabled = saved || clip.started;
    pair.querySelector("button")!.disabled = false;
  }
}
save.onclick = () => void upload();
pair.onsubmit = (e) => {
  e.preventDefault();
  void upload();
};
$("new").onclick = () => {
  if (!saved && !confirm("Discard this local take?")) return;
  player.pause();
  URL.revokeObjectURL(download.href);
  player.removeAttribute("src");
  player.load();
  clip = undefined;
  code.value = "";
  pair.hidden = true;
  $("source").hidden = $("transport").hidden = false;
  $("review").hidden = true;
  void connect(device.value);
};
window.addEventListener("beforeunload", (e) => {
  if (recording || (clip && !saved)) {
    e.preventDefault();
    e.returnValue = true;
  }
});
window.addEventListener("pagehide", () => {
  if (input) idle();
});
