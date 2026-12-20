import type { Rig } from "../amp/audio.ts";
import { Take, request } from "./take.ts";
import "./style.css";

type Summary = {
  id: string;
  createdAt: string;
  guitar: { name: string };
  bytes: number;
  sampleRate: number;
  finishedAt: string | null;
};
export function sessions(rig: Rig) {
  const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
    document.getElementById(id) as T;
  const dialog = $<HTMLDialogElement>("sessions"),
    opener = $("history"),
    status = $("session-status"),
    pair = $<HTMLFormElement>("pair"),
    code = $<HTMLInputElement>("pair-code"),
    toggle = $("record"),
    list = $("takes"),
    player = $<HTMLAudioElement>("replay"),
    mark = $("mark");
  const key = "auto-record-v1";
  let enabled = false,
    serial = 0,
    current: Take | undefined,
    timer: number | undefined;
  const saving = new Map<number, Take>();
  try {
    enabled = localStorage.getItem(key) === "yes";
  } catch {}
  function display() {
    opener.title = current
      ? "Sessions · Press M to mark a misfire"
      : "Sessions";
    opener.classList.toggle("recording", !!current);
    opener.textContent = current
      ? "● REC"
      : saving.size
        ? "Saving…"
        : enabled
          ? "● Armed"
          : "Sessions";
    toggle.textContent = enabled
      ? "Turn off recording"
      : "Record live sessions";
    mark.hidden = !current;
  }
  function arm(value: boolean) {
    enabled = value;
    try {
      localStorage.setItem(key, value ? "yes" : "no");
    } catch {}
    live(rig.connected);
  }
  function fail(e: unknown) {
    status.textContent = e instanceof Error ? e.message : String(e);
  }
  function live(active: boolean) {
    if (current && (!active || !enabled)) {
      clearInterval(timer);
      current = undefined;
      rig.capture(0);
    } else if (!current && active && enabled) {
      player.pause();
      current = new Take(rig, (message) => {
        arm(false);
        fail(message);
        $("error").textContent = "Recording stopped. " + message;
      });
      saving.set(++serial, current);
      rig.capture(serial);
      const start = rig.clock.currentTime;
      timer = window.setInterval(() => {
        if (rig.clock.currentTime - start >= 600) {
          live(false);
          live(true);
        }
      }, 1000);
    }
    display();
  }
  rig.onLive = live;
  rig.onCapture = (data) =>
    saving.get(data.capture)?.block(data, () => {
      saving.delete(data.capture);
      display();
      if (dialog.open) void refresh();
    });
  rig.midi.onRecordedTab = (tab) => current?.tab(tab);
  rig.midi.onMessage = (bytes) => current?.midi(bytes);
  rig.midi.onSettings = rig.onSettings = () => current?.change();
  window.addEventListener("beforeunload", (e) => {
    if (saving.size) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  function row(t: Summary) {
    const item = document.createElement("div"),
      title = document.createElement("span"),
      play = document.createElement("button"),
      remove = document.createElement("button");
    const seconds = Math.round(t.bytes / 4 / t.sampleRate);
    title.textContent =
      (t.guitar?.name || "Guitar") +
      " · " +
      new Date(t.createdAt).toLocaleString() +
      " · " +
      Math.floor(seconds / 60) +
      ":" +
      String(seconds % 60).padStart(2, "0") +
      (t.finishedAt ? "" : " · partial");
    play.textContent = "Dry";
    play.disabled = !t.bytes;
    const path = "sessions/" + t.id;
    play.onclick = () => {
      player.hidden = false;
      player.src = "/api/" + path + "/audio";
      player.play().catch(fail);
    };
    remove.textContent = "Delete";
    remove.disabled = !!saving.size && !t.finishedAt;
    remove.onclick = async () => {
      if (!confirm("Permanently delete this take?")) return;
      try {
        player.pause();
        await request(path, undefined, "DELETE");
        await refresh();
      } catch (e) {
        fail(e);
      }
    };
    item.append(title, play, remove);
    return item;
  }
  async function refresh() {
    try {
      const takes: Summary[] = await (await request("sessions")).json();
      list.replaceChildren(...takes.map(row));
      pair.hidden = true;
      toggle.hidden = false;
      status.textContent = takes.length ? "" : "No takes yet.";
    } catch (e) {
      pair.hidden = false;
      toggle.hidden = !enabled;
      list.replaceChildren();
      fail(e);
    }
  }
  pair.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await request("pair", { code: code.value.trim() });
      code.value = "";
      await refresh();
    } catch (e) {
      fail(e);
    }
  };
  opener.onclick = () => {
    dialog.showModal();
    void refresh();
  };
  dialog.onclose = () => {
    player.pause();
    player.removeAttribute("src");
    player.hidden = true;
  };
  toggle.onclick = () => {
    arm(!enabled);
    dialog.close();
  };
  mark.onclick = () => {
    current?.mark();
    status.textContent = "Marked for review.";
  };
  window.addEventListener("keydown", (e) => {
    if (
      !current ||
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.key.toLowerCase() !== "m" ||
      document.querySelector("dialog[open]")
    )
      return;
    current.mark();
    opener.textContent = "Marked";
    window.setTimeout(display, 800);
  });
  $("close-sessions").onclick = () => dialog.close();
  display();
}
