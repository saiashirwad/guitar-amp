import { riffs } from "./riffs.ts";
import { landscape } from "./landscape.ts";
import riff from "./guitar.mp3?inline";
import type { Rig } from "./amp/audio.ts";

export function transport(
  rig: Rig,
  icons: () => void,
  mode: (midi: boolean) => void,
) {
  const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
    document.querySelector<T>(selector)!;
  const play = $("#play"),
    connect = $("#connect"),
    input = $<HTMLDialogElement>("#input"),
    device = $<HTMLSelectElement>("#device");
  function compare(value: "dry" | "amp" | "midi") {
    mode(value === "midi");
    rig.setDry(value === "dry");
    for (const id of ["dry", "amp", "midi"])
      $("#" + id).setAttribute("aria-pressed", String(value === id));
  }
  for (const id of ["dry", "amp", "midi"] as const)
    $("#" + id).onclick = () => compare(id);
  const track = $<HTMLSelectElement>("#track");
  const clips = [{ name: "Demo riff", url: riff }, ...riffs];
  clips.forEach((clip, i) => track.add(new Option(clip.name, String(i))));
  const requested =
    location.hash === "#metal"
      ? "Palm mutes"
      : location.hash === "#midi"
        ? "Blues lead"
        : "Demo riff";
  track.selectedIndex = Math.max(
    0,
    clips.findIndex((c) => c.name === requested),
  );
  function load() {
    return fetch(clips[track.selectedIndex].url).then((r) => {
      if (!r.ok) throw Error("Clip unavailable");
      return r.arrayBuffer();
    });
  }
  let demo = load();
  track.onchange = () =>
    run(async () => {
      demo = load();
      await waveform();
      if (loop) loop = await rig.demo(await demo);
      draw();
    });
  const canvas = $<HTMLCanvasElement>("#wave"),
    pen = canvas.getContext("2d")!;
  const animate = landscape($<HTMLCanvasElement>("#scene"));
  let peaks = new Float32Array(0);
  async function waveform() {
    const ctx = new OfflineAudioContext(1, 1, 24000);
    const data = (
      await ctx.decodeAudioData((await demo).slice(0))
    ).getChannelData(0);
    peaks = new Float32Array(1600);
    data.forEach((v, i) => {
      const bin = Math.floor((i * peaks.length) / data.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(v));
    });
    draw();
  }
  let live = false,
    loop: Awaited<ReturnType<Rig["demo"]>> | undefined;
  const samples = new Float32Array(1024);
  function draw() {
    animate(Boolean(loop || live));
    canvas.width = canvas.clientWidth * 2;
    const elapsed = loop
      ? (loop.context.currentTime - loop.start) % loop.duration
      : 0;
    $("#time").textContent =
      "0:" + String(Math.floor(elapsed)).padStart(2, "0");
    if (live) rig.meter?.getFloatTimeDomainData(samples);
    const data = live ? samples : peaks;
    const count = Math.floor(canvas.width / 8);
    for (let i = 0; i < count; i++) {
      let peak = 0;
      for (
        let j = Math.floor((i * data.length) / count);
        j < ((i + 1) * data.length) / count;
        j++
      )
        peak = Math.max(peak, Math.abs(data[j]));
      const h = 4 + 76 * Math.sqrt(peak);
      pen.fillStyle =
        live || (loop && i / count < elapsed / loop.duration)
          ? "#ff542b"
          : "#797a73";
      pen.beginPath();
      pen.roundRect(8 * i, 42 - h / 2, 4, h, 2);
      pen.fill();
    }
  }
  new ResizeObserver(draw).observe(canvas);
  function report(e: unknown) {
    $("#error").textContent = e instanceof Error ? e.message : String(e);
  }
  waveform().catch(report);
  function state() {
    $("#connect span").textContent = live ? "Disconnect" : "Connect guitar";
    connect.classList.toggle("live", live);
    play.innerHTML =
      '<i data-lucide="' + (loop || live ? "square" : "play") + '"></i>';
    play.setAttribute("aria-label", loop || live ? "Stop" : "Play demo");
    track.hidden = live;
    $("#live").hidden = !live;
    $("#time").hidden = live;
    icons();
    draw();
  }
  setInterval(() => {
    if (loop || live) draw();
  }, 40);
  function stop() {
    rig.stop();
    loop = undefined;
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
          loop = await rig.demo(await demo);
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
      loop = undefined;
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
