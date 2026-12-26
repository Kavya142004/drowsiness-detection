// Decides from the numbers of each picture if a driver gets sleepy. The same rules are in backend/app/services/monitor.py,
// and both versions are tested with the same cases (backend/tests/monitor_cases.json).
import type { DriveEvent, Level } from "./drive";

export const CALIBRATION = 4; // seconds at the start to learn how open the eyes of this person are
const CLOSED_ALARM = 1.5;
const HEAD_ALARM = 2;
const AWAY_ALARM = 2.5;
const NO_FACE_AFTER = 3;
const YAWN_TIME = 1.2;
const YAWN_RATIO = 0.5;
const HEAD_ANGLE = 18; // degrees more than at the start
const AWAY_ANGLE = 35; // to the left or right
const WINDOW = 60;
const YAWN_WINDOW = 300;
const PERCLOS_TIRED = 0.15;
const PERCLOS_RESTED = 0.1;
const PERCLOS_AFTER = 20;
const BREAK_AFTER = 2 * 3600;
const MAX_STEP = 1; // a longer gap between two pictures does not count (the browser was paused)

/** Measurements of one picture. `face` is false when nobody was found. */
export type Frame = {
  time: number;
  face: boolean;
  ear: number; // eye aspect ratio
  closed: number; // probability from the CNN
  mouth: number;
  pitch: number;
  yaw: number;
};

const ALARMS = ["eyes_closed", "head_down", "looking_away"] as const;
export type AlarmKind = (typeof ALARMS)[number];

export type Judgement = {
  level: Level;
  reason: AlarmKind | null;
  closed: boolean;
  ear: number;
  open_ear: number | null;
  pitch: number;
  yaw: number;
  perclos: number;
  blinks: number;
  yawns: number;
  alarms: number;
  seconds: number;
  needs_break: boolean;
};

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export class Monitor {
  events: DriveEvent[] = [];
  points: { time: number; perclos: number }[] = []; // one per 5 seconds, for the chart
  seconds = 0;
  frames = 0;
  blinks = 0;
  highestPerclos = 0;
  private history: { time: number; step: number; closed: boolean }[] = []; // the last minute
  private since: Record<string, number> = {}; // when did a state begin?
  private firstFrames: Frame[] = [];
  private normal: { ear: number; pitch: number; yaw: number } | null = null;
  private lastTime: number | null = null;

  add(frame: Frame): Judgement {
    const { time } = frame;
    const step =
      this.lastTime === null
        ? 0
        : Math.min(Math.max(time - this.lastTime, 0), MAX_STEP);
    this.lastTime = time;
    this.seconds += step;
    this.frames++;

    if (!frame.face) {
      for (const kind of [...ALARMS, "yawn"]) delete this.since[kind];
      this.check("no_face", true, time, NO_FACE_AFTER);
      return this.answer(frame, "no_face", null, false);
    }
    this.check("no_face", false, time, NO_FACE_AFTER);
    if (!this.normal) {
      this.calibrate(frame);
      return this.answer(frame, "calibrating", null, false);
    }

    const closed = this.isClosed(frame, this.normal.ear);
    this.history.push({ time, step, closed });
    while (this.history[0].time < time - WINDOW) this.history.shift();

    const closedSince = this.since.eyes_closed;
    const active = {
      eyes_closed: this.check("eyes_closed", closed, time, CLOSED_ALARM),
      head_down: this.check(
        "head_down",
        frame.pitch - this.normal.pitch > HEAD_ANGLE,
        time,
        HEAD_ALARM,
      ),
      looking_away: this.check(
        "looking_away",
        Math.abs(frame.yaw - this.normal.yaw) > AWAY_ANGLE,
        time,
        AWAY_ALARM,
      ),
    };
    const length = time - closedSince;
    if (!closed && length > 0 && length < 0.5) this.blinks++;
    this.check("yawn", frame.mouth > YAWN_RATIO, time, YAWN_TIME);

    const perclos = this.perclos();
    this.highestPerclos = Math.max(this.highestPerclos, perclos);
    const yawns = this.events.filter(
      (e) => e.kind === "yawn" && e.start > time - YAWN_WINDOW,
    );
    // Two limits, so that a value around 15% does not switch on and off all the time.
    const limit = "tired" in this.since ? PERCLOS_RESTED : PERCLOS_TIRED;
    const tired = perclos >= limit || yawns.length >= 3;
    this.check("tired", tired, time, 0);
    const reason = ALARMS.find((kind) => active[kind]) ?? null;
    if (!this.points.length || time - this.points.at(-1)!.time >= 5)
      this.points.push({ time: round(time, 1), perclos: round(perclos, 3) });
    return this.answer(
      frame,
      reason ? "alarm" : tired ? "tired" : "awake",
      reason,
      closed,
    );
  }

  /** Eyes are different, so we compare with this person and not with a fixed number. */
  private calibrate(frame: Frame) {
    if (frame.closed < 0.5) this.firstFrames.push(frame);
    const good = this.firstFrames;
    if (good.length < 10 || good.at(-1)!.time - good[0].time < CALIBRATION)
      return;
    this.normal = {
      ear: median(good.map((f) => f.ear)),
      pitch: median(good.map((f) => f.pitch)),
      yaw: median(good.map((f) => f.yaw)),
    };
  }

  /** Both methods have one vote each: the points of the eye and the CNN. */
  private isClosed(frame: Frame, openEar: number) {
    const openness = frame.ear / openEar;
    const fromPoints = Math.min(Math.max((0.9 - openness) / 0.5, 0), 1); // 90% open: 0, 40% open: 1
    return (fromPoints + frame.closed) / 2 > 0.6;
  }

  /** True when a state lasts longer than `after` seconds. Saves it as an event. */
  private check(kind: string, active: boolean, time: number, after: number) {
    if (!active) {
      delete this.since[kind];
      return false;
    }
    const start = (this.since[kind] ??= time);
    if (time - start < after) return false;
    let last = this.events.findLast((e) => e.kind === kind);
    if (last?.start !== start) {
      last = { kind, start, seconds: 0 };
      this.events.push(last);
    }
    last.seconds = round(time - start, 2);
    return true;
  }

  /** Share of the last minute with closed eyes (PERCLOS) */
  private perclos() {
    let total = 0;
    let closed = 0;
    for (const row of this.history) {
      total += row.step;
      if (row.closed) closed += row.step;
    }
    return total < PERCLOS_AFTER ? 0 : closed / total;
  }

  count(...kinds: string[]) {
    return this.events.filter((e) => kinds.includes(e.kind)).length;
  }

  private answer(
    frame: Frame,
    level: Level,
    reason: AlarmKind | null,
    closed: boolean,
  ): Judgement {
    return {
      level,
      reason,
      closed,
      ear: round(frame.ear, 3),
      open_ear: this.normal && round(this.normal.ear, 3),
      pitch: round(frame.pitch - (this.normal?.pitch ?? 0), 1),
      yaw: round(frame.yaw - (this.normal?.yaw ?? 0), 1),
      perclos: round(this.perclos(), 3),
      blinks: this.blinks,
      yawns: this.count("yawn"),
      alarms: this.count(...ALARMS),
      seconds: round(this.seconds, 1),
      needs_break: this.seconds >= BREAK_AFTER,
    };
  }
}
