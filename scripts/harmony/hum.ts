import { compileCorrelator } from "../../src/midi/correlator.ts";
import { listen, rate } from "../ear/listen.ts";

// Ignore breaths, onset scoops and brief octave jumps. Guide the harmony
// with the longest stable pitch rather than averaging the whole recording.
export function heldNote(samples: Float32Array, kernel?: WebAssembly.Module) {
  const notes = listen(samples, kernel);
  const longest = notes.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (!longest || longest.end - longest.start < 0.24)
    throw Error("Hold one clear note a little longer.");
  return longest.key;
}
export async function hum(signal: AbortSignal, onReady: () => void) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    throw Error("Microphone unavailable. Try the note buttons.");
  const pending = navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  // Permission prompts can stay open indefinitely. If cancelled, return
  // control immediately and release a stream even if permission arrives late.
  const stream = await new Promise<MediaStream>((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    pending.then((input) => {
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) input.getTracks().forEach((t) => t.stop());
      resolve(input);
    }, reject);
  });
  try {
    signal.throwIfAborted();
    const mic = new MediaRecorder(stream),
      parts: Blob[] = [];
    await new Promise<void>((resolve, reject) => {
      const stop = () => {
        if (mic.state === "recording") mic.stop();
      };
      const timer = window.setTimeout(stop, 2800);
      function release() {
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
      }
      mic.ondataavailable = (e) => parts.push(e.data);
      mic.onerror = () => {
        release();
        reject(Error("Could not record the note."));
      };
      mic.onstop = () => {
        release();
        resolve();
      };
      mic.start();
      signal.addEventListener("abort", stop);
      onReady();
    });
    signal.throwIfAborted();
    const context = new OfflineAudioContext(1, 1, rate);
    const decoded = await context.decodeAudioData(
      await new Blob(parts).arrayBuffer(),
    );
    return heldNote(decoded.getChannelData(0), await compileCorrelator());
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
