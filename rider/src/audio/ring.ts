/**
 * The offer modal's looping ring + vibration — docs/RIDER-APP.md R5b:
 * "play a looping ring (expo-audio, bundled asset) and vibrate until
 * answered/expired." The asset is generated, not downloaded — see
 * `scripts/generate-ring-tone.mjs` and its own doc comment for why and
 * how to regenerate it.
 *
 * One hook, `useOfferRing(active)`, rather than exposing `play`/`stop`
 * separately: `OfferModal` unmounts the instant an offer is answered or
 * replaced by the next poll, and tying the sound to mount/prop state
 * (not to imperative calls a caller could forget to pair) is what
 * guarantees it can never keep ringing after the modal is gone.
 */
import { useEffect } from "react";
import { Vibration } from "react-native";
import { useAudioPlayer } from "expo-audio";

// `require` is how Metro resolves a bundled binary asset; there is no
// static-import form for a non-JS file.
const RING_ASSET = require("../../assets/audio/offer-ring.wav") as number;

/**
 * Mirrors the WAV's own beep–beep–pause shape (two 240ms tones 140ms
 * apart, then a pause) so the phone's vibration motor pulses in time with
 * what's audible, rather than buzzing continuously underneath it. Index 0
 * is the initial delay (none); `Vibration.vibrate(pattern, true)` repeats
 * the whole pattern from index 1 onward.
 */
const VIBRATION_PATTERN = [0, 240, 140, 240, 520];

export function useOfferRing(active: boolean): void {
  const player = useAudioPlayer(RING_ASSET);

  useEffect(() => {
    // `expo-audio`'s `AudioPlayer` is a native `SharedObject` whose
    // playback properties (`loop`, `volume`, …) are documented as plain
    // assignment, not a setter method — there is no `{ loop: true }`
    // constructor option. The eslint-plugin-react-hooks "immutability"
    // rule assumes anything a hook returns is a React value; this one is
    // deliberately a mutable native handle.
    // eslint-disable-next-line react-hooks/immutability -- expo-audio's own documented API for a SharedObject, not a React value
    player.loop = true;
  }, [player]);

  useEffect(() => {
    if (!active) return;
    void player.seekTo(0);
    player.play();
    Vibration.vibrate(VIBRATION_PATTERN, true);
    return () => {
      player.pause();
      Vibration.cancel();
    };
  }, [active, player]);
}
