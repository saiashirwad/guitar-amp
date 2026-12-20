import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import {
  createIcons,
  ChevronDown,
  Play,
  Square,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide";
import { Rig } from "./amp/audio.ts";
import { instruments } from "./midi/bank.ts";
import { midiPanel } from "./panel.ts";
import { profiles } from "./profiles.ts";
import { sessions } from "./sessions/panel.ts";
import { transport } from "./transport.ts";
import "./style.css";
import "./midi.css";
import "./fret-display.css";

const rig = new Rig();
const instrument = document.querySelector<HTMLSelectElement>("#instrument")!;
instruments.forEach((name, i) => instrument.add(new Option(name, String(i))));
instrument.onchange = () => rig.midi.select(+instrument.value);
document
  .querySelectorAll<HTMLButtonElement>("footer button[type=button]")
  .forEach((b) => (b.onclick = () => b.closest("dialog")!.close()));
midiPanel(rig);
profiles(rig);
sessions(rig);
transport(rig, () =>
  createIcons({
    icons: { ChevronDown, Play, Square, SlidersHorizontal, Volume2, VolumeX },
  }),
);
document.body.classList.add("ready");
