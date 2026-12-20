import type { Setup } from "./position.ts";
import { hz } from "./notes.ts";

export const tunings = {
  "All fourths": [40, 45, 50, 55, 60, 65],
  Standard: [40, 45, 50, 55, 59, 64],
  "Half step down": [39, 44, 49, 54, 58, 63],
  "Drop D": [38, 45, 50, 55, 59, 64],
  DADGAD: [38, 45, 50, 55, 57, 62],
  "Open D": [38, 45, 50, 54, 57, 62],
  "Open G": [38, 43, 50, 55, 59, 62],
  "Drop C": [36, 43, 48, 53, 57, 62],
  "B standard": [35, 40, 45, 50, 54, 59],
  "7-string": [35, 40, 45, 50, 55, 59, 64],
  "Drop A": [33, 40, 45, 50, 55, 59, 64],
  "8-string": [30, 35, 40, 45, 50, 55, 59, 64],
  "Drop E": [28, 35, 40, 45, 50, 55, 59, 64],
} as const;
export const fourths = (): Setup => ({
  open: [...tunings["All fourths"]],
  capo: 0,
  frets: 22,
});
// Missing setup on profiles and recordings predating tuning selection means standard.
export const standard = (): Setup => ({
  open: [...tunings.Standard],
  capo: 0,
  frets: 22,
});
export function tuningName(setup: Setup) {
  return (
    Object.entries(tunings).find(
      ([, keys]) => String(keys) === String(setup.open),
    )?.[0] ?? "Custom"
  );
}
export function validSetup(s: Setup) {
  return (
    s &&
    Array.isArray(s.open) &&
    s.open.length >= 6 &&
    s.open.length <= 8 &&
    s.open.every((key) => Number.isInteger(key) && key >= 28 && key <= 76) &&
    Number.isInteger(s.capo) &&
    s.capo >= 0 &&
    s.capo <= 12 &&
    Number.isInteger(s.frets) &&
    s.frets >= 18 &&
    s.frets <= 30 &&
    (s.stiffness === undefined ||
      (Array.isArray(s.stiffness) &&
        s.stiffness.length === s.open.length &&
        s.stiffness.every(
          (b) => Number.isFinite(b) && b >= 1e-6 && b <= 0.003,
        )))
  );
}
export function detectorTuning(setup?: Setup) {
  return setup
    ? {
        floorHz: hz(Math.min(...setup.open) + setup.capo),
        strings: setup.open.length,
        lowestKey: Math.min(...setup.open) + setup.capo,
        highestKey: Math.max(...setup.open) + setup.frets,
      }
    : {};
}
