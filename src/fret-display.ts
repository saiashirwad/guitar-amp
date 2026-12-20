import type { Rig } from "./amp/audio.ts";
import { standard, tuningName } from "./midi/setup.ts";
import { label } from "./midi/notes.ts";
import type { PlayedNote } from "./midi/transcription.ts";

export function fretDisplay(rig: Rig) {
  const neck = document.querySelector<HTMLCanvasElement>("#neck")!;
  const pen = neck.getContext("2d")!;
  let setup = standard(),
    notes: PlayedNote[] = [];
  let painting = false,
    previous = "";
  function repaint() {
    if (painting) return;
    painting = true;
    requestAnimationFrame(() => {
      painting = false;
      const details = [...notes]
        .sort(
          (a, b) =>
            (a.position?.best.string ?? 0) - (b.position?.best.string ?? 0),
        )
        .map((n) => {
          const pos = n.position;
          return (
            label(n.midi) +
            (pos
              ? " string " +
                pos.best.string +
                " fret " +
                pos.best.fret +
                (pos.confident ? "" : " estimated")
              : " unplaced")
          );
        })
        .join(", ");
      const signature = [
        details,
        neck.clientWidth,
        neck.clientHeight,
        devicePixelRatio,
      ].join("/");
      if (signature === previous) return;
      previous = signature;
      neck.ariaLabel = details || "Guitar fretboard";
      draw();
    });
  }
  rig.midi.onSetup = (guitar) => {
    setup = guitar.setup ?? standard();
    document.querySelector("#setup span")!.textContent =
      tuningName(setup) + (setup.capo ? " · capo " + setup.capo : "");
    previous = "";
    repaint();
  };
  rig.midi.onAnalysisError = () =>
    (document.getElementById("error")!.textContent =
      "String calibration unavailable. Using estimated positions.");
  rig.midi.onFrets = (current) => {
    notes = current.notes;
    repaint();
  };

  function draw() {
    const w = neck.clientWidth,
      h = neck.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(3, devicePixelRatio || 1);
    if (
      neck.width !== Math.round(w * scale) ||
      neck.height !== Math.round(h * scale)
    ) {
      neck.width = Math.round(w * scale);
      neck.height = Math.round(h * scale);
    }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, w, h);
    const count = setup.open.length;
    const small = w < 620;
    const edge = small ? 16 : 28;
    const bottom = h - edge - (small ? 20 : 26);
    const gap = (bottom - edge) / (count - 1);
    const y = (string: number) => edge + (string - 1) * gap;
    const frets = setup.frets - setup.capo;
    const nut = small ? 53 : 90;
    const step = (w - nut - (small ? 6 : 16)) / frets;
    const x = (fret: number) => (fret ? nut + (fret - 0.5) * step : nut * 0.73);
    const green = "#c4ed78",
      dark = "#232820";
    function line(
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color: string,
      width: number,
    ) {
      pen.beginPath();
      pen.moveTo(x1, y1);
      pen.lineTo(x2, y2);
      pen.lineWidth = width;
      pen.strokeStyle = color;
      pen.stroke();
    }
    function text(
      value: string,
      x: number,
      y: number,
      color: string,
      size: number,
    ) {
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillStyle = color;
      pen.font = "500 " + size + 'px "IBM Plex Mono", monospace';
      pen.fillText(value, x, y);
    }
    for (let i = 0; i <= frets; i++) {
      const left = nut + i * step;
      line(
        left,
        edge - 6,
        left,
        bottom + 6,
        i ? "#ffffff34" : "#c2c6b8",
        i ? 1 : 3,
      );
      if (i && [0, 3, 5, 7, 9].includes(i % 12)) {
        text(String(i), x(i), h - edge * 0.65, "#bcc3b3", small ? 9 : 13);
        for (const dy of i % 12 ? [0] : [-gap, gap]) {
          pen.fillStyle = "#b3c2a43d";
          pen.beginPath();
          pen.arc(
            x(i),
            y((count + 1) / 2) + dy,
            Math.min(5, step / 5),
            0,
            Math.PI * 2,
          );
          pen.fill();
        }
      }
    }
    for (let s = 1; s <= count; s++) {
      const current = notes.find((n) => n.position?.best.string === s);
      const py = y(s);
      text(
        label(current?.midi ?? setup.open[count - s] + setup.capo),
        nut * 0.28,
        py,
        current ? green : "#cbd1c4",
        small ? 10 : 15,
      );
      line(
        x(0),
        py,
        w - (small ? 6 : 16),
        py,
        current ? "#c4ed788c" : "#dde6d36b",
        0.7 + s * 0.18,
      );
      const pos = current?.position;
      if (!pos) continue;
      const fret = pos.best.fret,
        px = x(fret);
      const r = Math.min(small ? 11 : 17, gap * 0.44, Math.max(9, step * 0.46));
      pen.beginPath();
      pen.arc(px, py, r, 0, Math.PI * 2);
      pen.fillStyle = pos.confident ? green : dark;
      pen.fill();
      pen.strokeStyle = green;
      pen.lineWidth = 1.6;
      pen.stroke();
      text(
        String(fret),
        px,
        py + 0.5,
        pos.confident ? dark : green,
        Math.floor(r * 0.96),
      );
    }
  }
  new ResizeObserver(repaint).observe(neck);
}
