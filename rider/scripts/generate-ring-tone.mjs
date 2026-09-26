#!/usr/bin/env node
/**
 * Synthesises `assets/audio/offer-ring.wav` — the offer modal's looping
 * ring (docs/RIDER-APP.md R5b: "play a looping ring (expo-audio, bundled
 * asset) and vibrate until answered/expired").
 *
 * **The file is generated, never downloaded.** No stock "notification.mp3"
 * has a licence anyone here has checked, and a ringtone is the one sound a
 * rider hears dozens of times a shift — it needs to be ours to begin with,
 * not a maybe. This writes a plain 16-bit PCM mono WAV by hand (RIFF
 * header + samples), so there's no audio-encoding dependency either.
 *
 * The pattern is an old-style two-beep phone ring: two short tones close
 * together, then a pause, looped by the player (`src/audio/ring.ts` sets
 * `player.loop = true`) — recognisable as "something wants your
 * attention" without being a copy of anyone else's notification sound.
 *
 * **It writes the same bytes twice, under two names, and both are needed
 * (R6a).** `offer-ring.wav` is what the in-app modal plays through
 * `expo-audio` (`src/audio/ring.ts`), and it keeps its name. `offer_ring.wav`
 * is what the Android notification channel plays
 * (`src/push/channel.ts`): the `expo-notifications` config plugin copies a
 * sound into `res/raw/<same name>` and refuses any name that is not
 * `[a-z][a-z0-9_]*` — the hyphen in `offer-ring` makes `expo prebuild` throw
 * "Resource name "offer-ring" is not valid" — and an Android raw resource
 * cannot have a hyphen in its name anyway. `test/pushConfig.spec.ts` runs the
 * plugin's own code over the underscore file and pins that the two are one
 * sound.
 *
 * Regenerate after changing anything below (both files, always together):
 *   node scripts/generate-ring-tone.mjs
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const AUDIO_DIR = join(__dirname, "..", "assets", "audio");
/** The in-app modal's file (`expo-audio`), and the underscore twin the Android notification channel needs. */
const OUT_PATHS = [join(AUDIO_DIR, "offer-ring.wav"), join(AUDIO_DIR, "offer_ring.wav")];

const SAMPLE_RATE = 22050; // small file; a phone speaker gets nothing from more.
const BEEP_HZ = 880; // A5 — cuts through road noise without being shrill.
const BEEP_MS = 240;
const GAP_MS = 140; // between the two beeps of one "ring"
const TAIL_SILENCE_MS = 520; // gap before the clip loops back to the top
const FADE_MS = 8; // click-free start/end on every tone

/** One tone segment, with a linear fade in/out so looping never clicks. */
function renderTone(hz, ms) {
  const n = Math.round((SAMPLE_RATE * ms) / 1000);
  const fadeSamples = Math.round((SAMPLE_RATE * FADE_MS) / 1000);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let amplitude = 0.6; // headroom below full scale — a ring should not clip
    if (i < fadeSamples) amplitude *= i / fadeSamples;
    else if (i > n - fadeSamples) amplitude *= (n - i) / fadeSamples;
    out[i] = Math.round(amplitude * 0x7fff * Math.sin(2 * Math.PI * hz * t));
  }
  return out;
}

function renderSilence(ms) {
  return new Int16Array(Math.round((SAMPLE_RATE * ms) / 1000));
}

function concat(...chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Int16Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const samples = concat(
  renderTone(BEEP_HZ, BEEP_MS),
  renderSilence(GAP_MS),
  renderTone(BEEP_HZ, BEEP_MS),
  renderSilence(TAIL_SILENCE_MS),
);

function writeWav(samples) {
  const dataSize = samples.length * 2; // 16-bit
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");

  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate (mono, 16-bit)
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample

  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(samples[i], 44 + i * 2);
  }
  return buffer;
}

mkdirSync(AUDIO_DIR, { recursive: true });
const wav = writeWav(samples);
for (const path of OUT_PATHS) {
  writeFileSync(path, wav);
  console.log(`Wrote ${path} (${(samples.length / SAMPLE_RATE).toFixed(2)}s, ${samples.length * 2} bytes of audio data)`);
}
