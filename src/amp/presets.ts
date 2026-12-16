export const controls = [
  "Distortion",
  "Boost",
  "Thickness",
  "Sparkle",
  "Sustain",
  "Space",
] as const;
export type Control = (typeof controls)[number];
export type Settings = Record<Control, number>;
export interface Tone {
  name: string;
  knobs: Settings;
  voice: {
    trimDb: number;
    tight: number;
    mids: number;
    focus: number;
    cutoff: number;
    echo: number;
    bias: number;
    attackDb?: number;
    cabinet?: "open" | "stack" | "vintage" | "v30";
    echoStyle?: "tape" | "dual";
    fuzz?: boolean;
    sag?: number;
    gateDb?: number;
    labels?: [string, string, string, string, string, string];
  };
}

function tone(
  name: string,
  [Distortion, Boost, Thickness, Sparkle, Sustain, Space]: [
    number,
    number,
    number,
    number,
    number,
    number,
  ],
  voice: Tone["voice"],
): Tone {
  return {
    name,
    knobs: { Distortion, Boost, Thickness, Sparkle, Sustain, Space },
    voice,
  };
}
export const presets = [
  tone("Guthrie Govan Lead", [62, 38, 56, 68, 55, 27], {
    gateDb: -65,
    cabinet: "stack",
    sag: 0.17,
    labels: ["Growl", "Push", "Body", "Clarity", "Sing", "Space"],
    trimDb: -1.4,
    tight: 145,
    mids: 3,
    focus: 1550,
    cutoff: 4900,
    echo: 305,
    bias: 0.13,
  }),
  tone("Eric Johnson Lead", [74, 54, 67, 32, 78, 44], {
    gateDb: -65,
    cabinet: "vintage",
    sag: 0.33,
    labels: ["Grit", "Push", "Warmth", "Shine", "Bloom", "Echo"],
    trimDb: -1.1,
    tight: 108,
    mids: 6,
    focus: 880,
    cutoff: 3450,
    echoStyle: "tape",
    echo: 395,
    bias: 0.22,
  }),
  tone("Mateus Asato Clean", [19, 17, 54, 66, 48, 42], {
    cabinet: "open",
    sag: 0.2,
    labels: ["Grit", "Lift", "Warmth", "Chime", "Bloom", "Air"],
    trimDb: 3.7,
    tight: 85,
    mids: -1,
    focus: 650,
    cutoff: 5450,
    echo: 355,
    bias: 0.18,
  }),
  tone("Tosin Abasi Thump", [23, 26, 46, 79, 31, 7], {
    cabinet: "open",
    sag: 0.05,
    labels: ["Grit", "Punch", "Depth", "Snap", "Hold", "Room"],
    trimDb: 2.8,
    tight: 90,
    mids: 3,
    focus: 2050,
    cutoff: 6300,
    echo: 120,
    bias: 0.06,
    attackDb: 5,
  }),
  tone("Allan Holdsworth Lead", [68, 43, 63, 25, 91, 52], {
    gateDb: -65,
    cabinet: "vintage",
    sag: 0.24,
    labels: ["Heat", "Push", "Body", "Air", "Hang", "Space"],
    trimDb: -1.4,
    tight: 119,
    mids: 5,
    focus: 1170,
    cutoff: 3100,
    echo: 455,
    bias: 0.05,
    attackDb: -6,
  }),
  tone("Glass Clean", [5, 12, 42, 82, 24, 35], {
    cabinet: "open",
    sag: 0.12,
    labels: ["Grit", "Lift", "Body", "Sparkle", "Ring", "Air"],
    trimDb: 10.7,
    tight: 72,
    mids: -4,
    focus: 640,
    cutoff: 6100,
    echo: 235,
    bias: 0.04,
  }),
  tone("Blues Breakup", [34, 32, 61, 53, 36, 16], {
    cabinet: "vintage",
    sag: 0.4,
    labels: ["Breakup", "Push", "Fatness", "Bite", "Bloom", "Room"],
    trimDb: 0.2,
    tight: 98,
    mids: 3,
    focus: 740,
    cutoff: 4700,
    echo: 125,
    bias: 0.26,
  }),
  tone("Velvet Jazz", [9, 20, 78, 19, 32, 12], {
    cabinet: "open",
    sag: 0.2,
    labels: ["Grit", "Lift", "Warmth", "Clarity", "Hold", "Room"],
    trimDb: 6.2,
    tight: 68,
    mids: 2,
    focus: 520,
    cutoff: 3300,
    echo: 165,
    bias: 0.08,
  }),
  tone("Heavy Rhythm", [88, 64, 58, 58, 35, 4], {
    cabinet: "stack",
    sag: 0.09,
    labels: ["Crunch", "Punch", "Weight", "Bite", "Hang", "Room"],
    trimDb: 1.8,
    tight: 196,
    mids: -4,
    focus: 760,
    cutoff: 4450,
    echo: 180,
    bias: 0.07,
  }),

  tone("Hetfield Thrash", [79, 62, 61, 63, 20, 3], {
    cabinet: "v30",
    sag: 0.05,
    labels: ["Grind", "Punch", "Weight", "Cut", "Hold", "Room"],
    trimDb: -1.4,
    tight: 158,
    mids: -8,
    focus: 750,
    cutoff: 4750,
    echo: 100,
    bias: 0.08,
    attackDb: 2,
    gateDb: -60,
  }),
  tone("Gojira Rhythm", [86, 51, 66, 56, 26, 5], {
    cabinet: "v30",
    sag: 0.13,
    labels: ["Roar", "Slam", "Mass", "Bite", "Sustain", "Room"],
    trimDb: -0.2,
    tight: 130,
    mids: -2,
    focus: 540,
    cutoff: 4600,
    echo: 132,
    bias: 0.16,
    attackDb: 1,
    gateDb: -61,
  }),
  tone("Modern Djent", [68, 74, 43, 73, 14, 2], {
    cabinet: "v30",
    sag: 0.03,
    labels: ["Grind", "Punch", "Weight", "Clank", "Hold", "Room"],
    trimDb: -1.7,
    tight: 172,
    mids: 3,
    focus: 1510,
    cutoff: 5200,
    echo: 90,
    bias: 0.045,
    attackDb: 4,
    gateDb: -56,
  }),
  tone("Petrucci Lead", [72, 48, 55, 57, 77, 38], {
    gateDb: -65,
    echoStyle: "dual",
    cabinet: "v30",
    sag: 0.12,
    labels: ["Heat", "Focus", "Body", "Edge", "Sing", "Trails"],
    trimDb: -2.2,
    tight: 143,
    mids: 4,
    focus: 1270,
    cutoff: 4500,
    echo: 345,
    bias: 0.11,
    attackDb: -1,
  }),
  tone("Gilmour Lead", [59, 26, 70, 44, 74, 55], {
    gateDb: -65,
    echoStyle: "tape",
    fuzz: true,
    cabinet: "vintage",
    sag: 0.3,
    labels: ["Fuzz", "Push", "Warmth", "Shine", "Bloom", "Echo"],
    trimDb: -3.7,
    tight: 82,
    mids: -2,
    focus: 760,
    cutoff: 4200,
    echo: 380,
    bias: 0.035,
    attackDb: -2,
  }),
];

export function controlLabels(tone: Tone): string[] {
  return [...(tone.voice.labels ?? controls)];
}
