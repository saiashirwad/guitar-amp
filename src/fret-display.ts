import type { Rig } from "./amp/audio.ts";
import { standard, tuningName } from "./midi/setup.ts";
import { label } from "./midi/notes.ts";
import type { PlayedNote } from "./midi/transcription.ts";

const get = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const lime = "#c4ed78",
  amber = "#ffba65",
  ink = "#202821";
type TabNote = PlayedNote & { peak: number };
type Column = { start: number; notes: TabNote[] };

export function fretDisplay(rig: Rig) {
  const engine = rig.midi;
  let selected: Column | undefined;
  let origin: number | undefined;
  const neck = get<HTMLCanvasElement>("neck"),
    tab = get<HTMLCanvasElement>("tab"),
    wrapper = get("fret-display"),
    scroller = get("phrase"),
    status = get("playing"),
    legend = get("confidence");
  let setup = standard(),
    view = "neck",
    sounding: PlayedNote[] = [],
    columns: Column[] = [];
  let painting = false,
    follow = true;
  const notice = () =>
    setup.stiffness
      ? "Solid · identified　 Outline · possible"
      : "Outline · possible fingering";
  function repaint() {
    if (painting || view === "keys") return;
    painting = true;
    requestAnimationFrame(() => {
      painting = false;
      draw();
    });
  }
  function switchTo(next: string) {
    view = next;
    selected = undefined;
    for (const id of ["neck", "keys", "tab"])
      get("show-" + id).setAttribute("aria-pressed", String(view === id));
    wrapper.hidden = view === "keys";
    get("keyboard").hidden = !wrapper.hidden;
    neck.hidden = view !== "neck";
    scroller.hidden = view !== "tab";
    follow = true;
    repaint();
  }
  for (const id of ["neck", "keys", "tab"])
    get("show-" + id).onclick = () => switchTo(id);
  scroller.onscroll = () =>
    (follow =
      scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft < 20);
  function inspect(col?: Column) {
    selected = col === selected ? undefined : col;
    follow = !selected;
    repaint();
  }
  tab.onclick = (event) =>
    inspect(columns[Math.round((event.offsetX - 52) / 34)]);
  scroller.onkeydown = (event) => {
    if (event.key === "Escape") return inspect();
    if (!["ArrowLeft", "ArrowRight"].includes(event.key) || !columns.length)
      return;
    event.preventDefault();
    const from = selected ? columns.indexOf(selected) : columns.length;
    const index = Math.max(
      0,
      Math.min(columns.length - 1, from + (event.key === "ArrowLeft" ? -1 : 1)),
    );
    if (columns[index] !== selected) inspect(columns[index]);
    scroller.scrollLeft = 52 + index * 34 - scroller.clientWidth / 2;
  };
  engine.onSetup = (guitar) => {
    const next = guitar.setup ?? standard();
    if (JSON.stringify(setup) !== JSON.stringify(next)) {
      columns = [];
      selected = origin = undefined;
      sounding = [];
    }
    setup = next;
    get("setup").textContent =
      tuningName(setup) + (setup.capo ? " · capo " + setup.capo : "");
    const count = setup.open.length;
    get("pitches").style.gridTemplateColumns =
      "repeat(" + count + ",minmax(0,1fr))";
    Array.from(get("pitches").children).forEach((c, i) => {
      (c as HTMLElement).hidden = i >= count;
    });
    repaint();
  };
  engine.onAnalysisError = () =>
    (get("error").textContent =
      "Fret detection unavailable. MIDI playback is still active.");
  engine.onTab = ({ notes, frame }) => {
    if (!frame) {
      sounding = [];
      repaint();
      return;
    }
    sounding = notes;
    const rate = rig.clock.sampleRate;
    for (const n of notes) {
      let updated = false;
      for (let i = columns.length - 1; i >= 0; i--) {
        const col = columns[i];
        const j = col.notes.findIndex(
          (old) => old.start === n.start && old.id === n.id,
        );
        if (j >= 0) {
          const peak = col.notes[j].peak;
          const delta = n.midi - n.key;
          col.notes[j] = {
            ...n,
            peak: Math.abs(delta) > Math.abs(peak) ? delta : peak,
          };
          updated = true;
          break;
        }
      }
      if (updated) continue;
      const event = { ...n, peak: n.midi - n.key };
      origin ??= n.start;
      const last = columns.at(-1);
      if (
        last &&
        Math.abs(n.start - last.start) < rate * 0.065 &&
        !last.notes.some(
          (m) =>
            n.position && m.position?.best.string === n.position.best.string,
        )
      ) {
        last.notes.push(event);
      } else columns.push({ start: n.start, notes: [event] });
      if (columns.length > 64 && columns.shift() === selected) inspect();
    }
    repaint();
  };
  function draw() {
    if (wrapper.hidden || !wrapper.clientWidth) return;
    const isTab = view === "tab",
      canvas = isTab ? tab : neck;
    const height = canvas.clientHeight;
    const width = isTab
      ? Math.max(scroller.clientWidth, columns.length * 34 + 50)
      : neck.clientWidth;
    if (width < 1 || height < 1) return;
    const scale = Math.min(3, window.devicePixelRatio || 1);
    if (isTab) canvas.style.width = width + "px";
    if (
      canvas.width !== Math.round(width * scale) ||
      canvas.height !== Math.round(height * scale)
    ) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    const pen = canvas.getContext("2d")!;
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, width, height);
    const count = setup.open.length,
      gap = (height - 42) / (count - 1);
    const y = (string: number) => 14 + (string - 1) * gap;
    const frets = setup.frets - setup.capo;
    const step = (width - 52) / frets;
    const x = (fret: number) => (fret ? 42 + (fret - 0.5) * step : 25);
    const line = (
      a: number,
      b: number,
      c: number,
      d: number,
      color: string,
      w = 1,
    ) => {
      pen.strokeStyle = color;
      pen.lineWidth = w;
      pen.beginPath();
      pen.moveTo(a, b);
      pen.lineTo(c, d);
      pen.stroke();
    };
    function text(
      value: string,
      x: number,
      y: number,
      color: string,
      size = 11,
    ) {
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillStyle = color;
      pen.font = "500 " + size + 'px "IBM Plex Mono", monospace';
      pen.fillText(value, x, y);
    }
    if (!isTab) {
      for (let i = 0; i <= frets; i++) {
        const left = 42 + i * step;
        line(
          left,
          5,
          left,
          y(count) + 8,
          i ? "#ffffff38" : "#d7dbc4",
          i ? 1 : 3,
        );
        if (i && [0, 3, 5, 7, 9].includes(i % 12)) {
          text(String(i), x(i), height - 10, "#bac1ae", step < 16 ? 9 : 11);
          for (const dy of i % 12 ? [0] : [-gap, gap]) {
            pen.fillStyle = "#c0cfaa48";
            pen.beginPath();
            pen.arc(
              x(i),
              y((count + 1) / 2) + dy,
              Math.min(4, step / 5),
              0,
              Math.PI * 2,
            );
            pen.fill();
          }
        }
      }
    }
    for (let s = 1; s <= count; s++) {
      const name = label(setup.open[count - s] + setup.capo);
      text(name, isTab ? 17 : 12, y(s), "#e1ebd4", isTab ? 10 : 9);
      line(
        isTab ? 34 : 27,
        y(s),
        width - 5,
        y(s),
        "#dbe7c471",
        isTab ? 1 : 0.6 + s * 0.17,
      );
    }
    function dot(n: PlayedNote, px: number, tabMode: boolean) {
      const estimate = n.position;
      if (!estimate) return;
      const { fret, string } = estimate.best,
        py = y(string);
      const r = Math.min(
        12,
        gap * 0.47,
        tabMode ? 12 : Math.max(8, step * 0.49),
      );
      const sure = estimate.confident && !n.inferred;
      const color = n.inferred ? amber : lime;
      pen.beginPath();
      pen.arc(px, py, r, 0, Math.PI * 2);
      pen.fillStyle = sure ? color : ink;
      pen.fill();
      pen.strokeStyle = color;
      pen.lineWidth = 1.5;
      pen.stroke();
      text(
        String(fret),
        px,
        py + 0.4,
        sure ? ink : color,
        Math.max(8, Math.floor(r)),
      );
      if (
        tabMode &&
        "peak" in n &&
        typeof n.peak === "number" &&
        Math.abs(n.peak) > 0.48
      )
        text(n.peak > 0 ? "↗" : "↘", px + 13, py - 6, amber);
    }
    if (isTab) {
      columns.forEach((col, i) => {
        const xx = 52 + i * 34;
        if (col === selected) {
          pen.fillStyle = "#c4ed7826";
          pen.fillRect(xx - 16, 1, 32, height - 2);
        }
        col.notes.forEach((n) => dot(n, xx, true));
        if (i % 3 === 0 && rig.clock)
          text(
            (
              Math.max(0, col.start - (origin ?? 0)) / rig.clock.sampleRate
            ).toFixed(1) + "s",
            xx,
            height - 10,
            "#c2cdb5",
            10,
          );
      });
      if (follow && !selected) scroller.scrollLeft = scroller.scrollWidth;
    } else {
      for (const n of sounding)
        if (n.position) dot(n, x(n.position.best.fret), false);
    }
    const displayed = selected?.notes ?? sounding;
    const details = displayed
      .map((n) => {
        const p = n.position?.best;
        const bend = Math.round(
          (selected && "peak" in n && typeof n.peak === "number"
            ? n.peak
            : n.midi - n.key) * 100,
        );
        return (
          label(n.key) +
          (p ? " · S" + p.string + " F" + p.fret : " · out of range") +
          (displayed.length === 1 && Math.abs(bend) > 4
            ? " " + (bend > 0 ? "+" : "") + bend + "¢"
            : "")
        );
      })
      .join("　");
    canvas.ariaLabel =
      (isTab ? "Recent guitar tab" : "Fretboard") + " " + details;
    status.textContent =
      details ||
      (isTab
        ? columns.length
          ? "Tap a chord to inspect"
          : "Play a phrase"
        : "");
    const single = displayed.length === 1 ? displayed[0] : undefined;
    const choices = single?.position?.alternatives
      .map((p) => "S" + p.string + " F" + p.fret)
      .join(" · ");
    legend.textContent = displayed.some((n) => n.inferred)
      ? "Amber · chord estimate"
      : single?.position?.confident
        ? "Identified"
        : choices
          ? "Also " + choices
          : notice();
    if (selected && displayed.length > 1) legend.textContent = "";
    legend.title = legend.textContent;
    status.title = details;
  }
  new ResizeObserver(repaint).observe(wrapper);
}
