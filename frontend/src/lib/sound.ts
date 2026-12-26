import type { Level } from "./drive";

/** Alarm sounds from the Web Audio API. Create it after a click, or the browser stays silent. */
export function createSound() {
  const context = new AudioContext();
  let next = 0; // do not play before this time

  function beep(
    frequency: number,
    delay: number,
    length: number,
    volume: number,
  ) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    tone.type = "square";
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start + length);
  }

  return {
    /** Called for every picture. An alarm repeats until the driver looks up again. */
    play(level: Level | "offline") {
      if (context.currentTime < next) return;
      if (level === "alarm") {
        navigator.vibrate?.([200, 100, 200]); // only phones can do this
        beep(880, 0, 0.18, 0.6);
        beep(1175, 0.2, 0.18, 0.6);
        next = context.currentTime + 0.45;
      } else if (level === "tired" || level === "offline") {
        beep(440, 0, 0.25, 0.15);
        beep(330, 0.3, 0.35, 0.15);
        next = context.currentTime + 30;
      }
    },
    /** After "tired" the next alarm must not wait 30 seconds. */
    ready(level: Level) {
      if (level === "alarm" && next > context.currentTime + 1) next = 0;
    },
    close: () => void context.close(),
  };
}
