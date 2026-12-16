import type { Chord } from "./voicings.ts";

function svg(width: number, height: number, body: string) {
  return (
    '<svg viewBox="0 0 ' +
    width +
    " " +
    height +
    '" aria-hidden="true">' +
    body +
    "</svg>"
  );
}

// Each voice leaves the same point. The spread at the right is the actual
// distance between notes. The common top (or bottom) pitch stays level.
export function stringsArt(chord: Chord, mode: "top" | "bass") {
  const anchor = chord[mode],
    y = mode === "top" ? 20 : 160;
  const rows = chord.notes.map((n, i) => {
    const end =
      y + (anchor - n) * Math.min(7.6, 140 / (chord.top - chord.bass));

    return (
      '<g style="--i:' +
      i +
      '"><path stroke-width="2.3" d="M 12 ' +
      y +
      " C 109 " +
      y +
      " 155 " +
      end +
      " 310 " +
      end +
      '"/>' +
      '<circle cx="310" cy="' +
      end +
      '" r="5.5" fill="currentColor" stroke="none"/></g>'
    );
  });
  return svg(
    328,
    180,
    rows.join("") +
      '<circle cx="12" cy="' +
      y +
      '" r="8" fill="currentColor"/>',
  );
}

export function diagram(chord: Chord, small = false) {
  const fingers = chord.frets.filter((n) => n > 0);
  const base = Math.max(...fingers) <= 4 ? 1 : Math.min(...fingers);
  const grid = [];
  for (let i = 0; i < 5; i++)
    grid.push(
      '<path stroke-width="' +
        (!i && base === 1 ? 4 : 1.1) +
        '" d="M35 ' +
        (36 + 30 * i) +
        'h150"/>',
    );
  if (base > 1) grid.push('<text x="14" y="57">' + base + "</text>");
  chord.frets.forEach((f, i) => {
    const x = 35 + i * 30;
    grid.push(
      '<path d="M' + x + ' 36v120" stroke-width="' + (2.15 - i * 0.25) + '"/>',
    );
    if (f > 0)
      grid.push(
        '<circle fill="currentColor" cx="' +
          x +
          '" cy="' +
          (51 + (f - base) * 30) +
          '" r="9.75"/>',
      );
    else
      grid.push(
        '<text x="' + x + '" y="24">' + (f === 0 ? "○" : "×") + "</text>",
      );
    if (!small)
      grid.push('<text x="' + x + '" y="179">' + (f < 0 ? "–" : f) + "</text>");
  });
  return svg(209, small ? 167 : 187, grid.join(""));
}
