"""Decides from the numbers of each frame if a driver gets sleepy.

The rules are simple on purpose, so that everybody can check why there was an alarm:

- eyes closed for 1.5 seconds: alarm
- head down for 2 seconds: alarm
- head turned to the side for 2.5 seconds: alarm
- eyes closed for more than 15% of the last minute (PERCLOS): tired
- three yawns in five minutes: tired
- two hours without a break: take one

The same rules are in frontend/src/lib/monitor.ts, because the alarm has to work without a connection.
Both versions are tested with the same cases (tests/monitor_cases.json).
"""

from collections import deque
from dataclasses import dataclass, field
from statistics import median

CALIBRATION = 4.0  # seconds at the start to learn how open the eyes of this person are
CLOSED_ALARM, HEAD_ALARM, AWAY_ALARM, NO_FACE_AFTER = 1.5, 2.0, 2.5, 3.0
YAWN_TIME, YAWN_RATIO = 1.2, 0.5
HEAD_ANGLE = 18  # degrees more than at the start
AWAY_ANGLE = 35  # to the left or right
WINDOW, YAWN_WINDOW = 60.0, 300.0
PERCLOS_TIRED, PERCLOS_RESTED, PERCLOS_AFTER = 0.15, 0.10, 20.0
BREAK_AFTER = 2 * 3600.0
ALARMS = ("eyes_closed", "head_down", "looking_away")
MAX_STEP = 1.0  # a longer gap between two frames does not count (the browser was paused)


@dataclass
class Frame:
    """Measurements of one picture. ``face`` is False when nobody was found."""

    time: float
    face: bool = True
    ear: float = 0.0  # eye aspect ratio
    closed: float = 0.0  # probability from the CNN
    mouth: float = 0.0
    pitch: float = 0.0
    yaw: float = 0.0


@dataclass
class Event:
    kind: str  # one of ALARMS, yawn, tired or no_face
    start: float
    seconds: float = 0.0


@dataclass
class Monitor:
    events: list[Event] = field(default_factory=list)
    points: list[dict] = field(default_factory=list)  # one per 5 seconds, for the chart
    history: deque = field(default_factory=deque)  # (time, seconds, closed) of the last minute
    since: dict[str, float] = field(default_factory=dict)  # when did a state begin?
    first_frames: list[Frame] = field(default_factory=list)
    open_ear: float | None = None
    normal_pitch: float = 0.0
    normal_yaw: float = 0.0
    last_time: float | None = None
    seconds: float = 0.0
    frames: int = 0
    blinks: int = 0
    highest_perclos: float = 0.0

    def add(self, frame: Frame) -> dict:
        step = 0.0
        if self.last_time is not None:
            step = min(max(frame.time - self.last_time, 0), MAX_STEP)
        self.last_time = frame.time
        self.seconds += step
        self.frames += 1

        if not frame.face:
            for kind in (*ALARMS, "yawn"):
                self.since.pop(kind, None)
            self.check("no_face", True, frame.time, NO_FACE_AFTER)
            return self.answer(frame, "no_face", None, False)
        self.check("no_face", False, frame.time, NO_FACE_AFTER)

        if self.open_ear is None:
            self.calibrate(frame)
            return self.answer(frame, "calibrating", None, False)

        closed = self.is_closed(frame)
        self.history.append((frame.time, step, closed))
        while self.history[0][0] < frame.time - WINDOW:
            self.history.popleft()

        closed_since = self.since.get("eyes_closed")
        away = abs(frame.yaw - self.normal_yaw) > AWAY_ANGLE
        active = {
            "eyes_closed": self.check("eyes_closed", closed, frame.time, CLOSED_ALARM),
            "head_down": self.check(
                "head_down", frame.pitch - self.normal_pitch > HEAD_ANGLE, frame.time, HEAD_ALARM
            ),
            "looking_away": self.check("looking_away", away, frame.time, AWAY_ALARM),
        }
        if not closed and closed_since is not None and 0 < frame.time - closed_since < 0.5:
            self.blinks += 1
        self.check("yawn", frame.mouth > YAWN_RATIO, frame.time, YAWN_TIME)

        perclos = self.perclos()
        self.highest_perclos = max(self.highest_perclos, perclos)
        yawns = [e for e in self.events if e.kind == "yawn" and e.start > frame.time - YAWN_WINDOW]
        # Two limits, so that a value around 15% does not switch on and off all the time.
        limit = PERCLOS_RESTED if "tired" in self.since else PERCLOS_TIRED
        tired = perclos >= limit or len(yawns) >= 3
        self.check("tired", tired, frame.time, 0)
        reason = next((kind for kind in ALARMS if active[kind]), None)
        level = "alarm" if reason else "tired" if tired else "awake"
        if not self.points or frame.time - self.points[-1]["time"] >= 5:
            self.points.append({"time": round(frame.time, 1), "perclos": round(perclos, 3)})
        return self.answer(frame, level, reason, closed)

    def calibrate(self, frame: Frame) -> None:
        """Eyes are different, so we compare with this person and not with a fixed number."""
        if frame.closed < 0.5:
            self.first_frames.append(frame)
        good = self.first_frames
        if len(good) >= 10 and good[-1].time - good[0].time >= CALIBRATION:
            self.open_ear = median(f.ear for f in good)
            self.normal_pitch = median(f.pitch for f in good)
            self.normal_yaw = median(f.yaw for f in good)

    def is_closed(self, frame: Frame) -> bool:
        """Both methods have one vote each: the points of the eye and the CNN."""
        openness = frame.ear / self.open_ear
        from_points = min(max((0.9 - openness) / 0.5, 0), 1)  # 90% open: 0, 40% open: 1
        return (from_points + frame.closed) / 2 > 0.6

    def check(self, kind: str, active: bool, time: float, after: float) -> bool:
        """True when a state lasts longer than ``after`` seconds. Saves it as an event."""
        if not active:
            self.since.pop(kind, None)
            return False
        start = self.since.setdefault(kind, time)
        if time - start < after:
            return False
        last = next((e for e in reversed(self.events) if e.kind == kind), None)
        if last is None or last.start != start:
            last = Event(kind, start)
            self.events.append(last)
        last.seconds = round(time - start, 2)
        return True

    def perclos(self) -> float:
        """Share of the last minute with closed eyes (PERCLOS)."""
        total = sum(step for _, step, _ in self.history)
        if total < PERCLOS_AFTER:
            return 0.0
        return sum(step for _, step, closed in self.history if closed) / total

    def answer(self, frame: Frame, level: str, reason: str | None, closed: bool) -> dict:
        return {
            "level": level,
            "reason": reason,
            "closed": closed,
            "ear": round(frame.ear, 3),
            "open_ear": self.open_ear and round(self.open_ear, 3),
            "pitch": round(frame.pitch - self.normal_pitch, 1),
            "yaw": round(frame.yaw - self.normal_yaw, 1),
            "perclos": round(self.perclos(), 3),
            "blinks": self.blinks,
            "yawns": sum(e.kind == "yawn" for e in self.events),
            "alarms": self.alarms,
            "seconds": round(self.seconds, 1),
            "needs_break": self.seconds >= BREAK_AFTER,
        }

    @property
    def alarms(self) -> int:
        return sum(e.kind in ALARMS for e in self.events)
