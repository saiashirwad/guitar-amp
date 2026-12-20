import { riffs } from "./riffs.ts";
import riff from "./guitar.mp3?inline";
import type { Rig } from "./amp/audio.ts";

export function transport(rig: Rig, icons: () => void) {
  const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
    document.querySelector<T>(selector)!;
  const play = $("#play"),
    connect = $("#connect"),
    input = $<HTMLDialogElement>("#input"),
    device = $<HTMLSelectElement>("#device");
  const track = $<HTMLSelectElement>("#track");
  const clips = [{ name: "Demo riff", url: riff }, ...riffs];
  clips.forEach((clip, i) => track.add(new Option(clip.name, String(i))));
  track.selectedIndex = location.protocol === "file:" ? 0 : 1;
  function load() {
    const selected = clips[track.selectedIndex].url;
    return fetch(selected).then((r) => {
      if (!r.ok) throw Error("Clip unavailable");
      return r.arrayBuffer();
    });
  }
  let live = false,
    loop = false;
  track.onchange = () => {
    if (loop)
      void run(async () => {
        await rig.demo(await load());
      });
  };
  function report(e: unknown) {
    $("#error").textContent = e instanceof Error ? e.message : String(e);
  }
  function state() {
    $("#connect span").textContent = live ? "Disconnect" : "Connect guitar";
    connect.classList.toggle("live", live);
    play.innerHTML = '<i data-lucide="' + (loop ? "square" : "play") + '"></i>';
    play.setAttribute("aria-label", loop ? "Stop" : "Play demo");
    $("#demo").hidden = live;
    icons();
  }
  function stop() {
    rig.stop();
    loop = false;
    live = false;
    state();
  }
  async function run(action: () => Promise<void>) {
    track.disabled = play.disabled = connect.disabled = true;
    $("#error").textContent = "";
    try {
      await action();
    } catch (e) {
      report(e);
    } finally {
      track.disabled = play.disabled = connect.disabled = false;
      state();
    }
  }
  play.onclick = () =>
    loop || live
      ? stop()
      : run(async () => {
          const [, data] = await Promise.all([rig.start(), load()]);
          await rig.demo(data);
          loop = true;
        });
  connect.onclick = () =>
    live
      ? stop()
      : run(async () => {
          if (!navigator.mediaDevices)
            throw Error("Guitar input needs HTTPS or localhost.");
          let devices = await navigator.mediaDevices.enumerateDevices();
          if (!devices.some((d) => d.kind === "audioinput" && d.label)) {
            const permission = await navigator.mediaDevices.getUserMedia({
              audio: true,
            });
            try {
              devices = await navigator.mediaDevices.enumerateDevices();
            } finally {
              permission.getTracks().forEach((t) => t.stop());
            }
          }
          device.replaceChildren(
            ...devices
              .filter((d) => d.kind === "audioinput")
              .map(
                (d, i) => new Option(d.label || "Input " + (i + 1), d.deviceId),
              ),
          );
          input.showModal();
        });
  $("#input form").onsubmit = (e) => {
    e.preventDefault();
    input.close();
    void run(async () => {
      await rig.connect(
        device.value,
        +$<HTMLSelectElement>("#channel").value,
        stop,
      );
      loop = false;
      live = true;
    });
  };
  const volume = $<HTMLInputElement>(".volume input");
  let previous = 55;
  function adjust() {
    rig.setVolume(+volume.value / 100);
    volume.style.setProperty("--fill", volume.value + "%");
    $("#mute").innerHTML =
      '<i data-lucide="' + (+volume.value ? "volume-2" : "volume-x") + '"></i>';
    $("#mute").setAttribute("aria-label", +volume.value ? "Mute" : "Unmute");
    icons();
  }
  volume.oninput = adjust;
  $("#mute").onclick = () => {
    if (+volume.value) {
      previous = +volume.value;
      volume.value = "0";
    } else volume.value = String(previous);
    adjust();
  };
  adjust();
}
