"""The rules are tested with invented measurements, so every case is exact."""

import json
from pathlib import Path

import pytest

from app.services.monitor import Frame, Monitor

FPS = 10


def play(monitor: Monitor, seconds: float, **values) -> dict:
    """Sends the same measurement for some seconds."""
    start = monitor.last_time or 0.0
    normal = {"ear": 0.30, "closed": 0.05, "mouth": 0.05, "pitch": 4.0}
    for i in range(1, round(seconds * FPS) + 1):
        result = monitor.add(Frame(round(start + i / FPS, 3), **(normal | values)))
    return result


SHUT = {"ear": 0.08, "closed": 0.97}


@pytest.fixture
def monitor() -> Monitor:
    monitor = Monitor()
    assert play(monitor, 3)["level"] == "calibrating"
    assert play(monitor, 2)["level"] == "awake"
    return monitor


def test_calibration_learns_the_eyes_of_this_person():
    monitor = Monitor()
    result = play(monitor, 5, ear=0.21)  # narrow eyes
    assert result["open_ear"] == 0.21
    assert play(monitor, 5, ear=0.21)["level"] == "awake"


def test_blink_is_not_an_alarm(monitor):
    for _ in range(6):
        assert play(monitor, 0.2, **SHUT)["level"] == "awake"
        result = play(monitor, 3)
    assert result["blinks"] == 6 and result["alarms"] == 0 and result["level"] == "awake"


def test_closed_eyes_give_one_alarm(monitor):
    assert play(monitor, 1.4, **SHUT)["level"] == "awake"
    assert play(monitor, 0.3, **SHUT)["level"] == "alarm"
    assert play(monitor, 2, **SHUT)["alarms"] == 1  # still the same alarm
    event = monitor.events[0]
    assert event.kind == "eyes_closed" and event.seconds == pytest.approx(3.6, abs=0.15)
    assert play(monitor, 0.5)["level"] != "alarm"


@pytest.mark.parametrize(
    ("ear", "closed", "expected"),
    [(0.30, 0.9, False), (0.10, 0.1, False), (0.20, 0.9, True), (0.12, 0.6, True)],
)
def test_points_and_cnn_must_agree(monitor, ear, closed, expected):
    assert play(monitor, 0.1, ear=ear, closed=closed)["closed"] is expected


def test_perclos_counts_the_last_minute(monitor):
    for _ in range(12):  # 1 of 5 seconds closed, never long enough for an alarm
        play(monitor, 1, **SHUT)
        result = play(monitor, 4)
    assert result["perclos"] == pytest.approx(0.2, abs=0.01)
    assert result["level"] == "tired" and result["alarms"] == 0
    assert play(monitor, 61)["level"] == "awake"


def test_yawns(monitor):
    for count in range(1, 4):
        assert play(monitor, 2, mouth=0.8)["yawns"] == count
        result = play(monitor, 5)
    assert result["level"] == "tired"
    assert play(monitor, 0.5, mouth=0.8)["yawns"] == 3  # speaking is not a yawn


def test_head_down(monitor):
    assert play(monitor, 1.5, pitch=30)["level"] == "awake"
    assert play(monitor, 1, pitch=30)["level"] == "alarm"
    assert monitor.events[-1].kind == "head_down"


def test_face_lost(monitor):
    assert play(monitor, 2, face=False)["level"] == "no_face"
    assert monitor.events == []
    play(monitor, 2, face=False)
    assert [e.kind for e in monitor.events] == ["no_face"]
    assert play(monitor, 1)["level"] == "awake"


def test_a_paused_browser_does_not_count_as_time(monitor):
    before = monitor.seconds
    monitor.add(Frame(monitor.last_time + 600, ear=0.3))
    assert monitor.seconds - before == 1


def test_tired_does_not_flicker():
    """One closed frame in seven is 14%: below the first limit, above the second one."""
    monitor, time = Monitor(), 0.0

    def drive(seconds, every):
        nonlocal time
        for number in range(int(seconds / 0.25)):
            closed = number % every == 0
            monitor.add(Frame(time, ear=0.05 if closed else 0.3, closed=0.99 if closed else 0.01))
            time += 0.25

    drive(90, 7)
    assert not monitor.events
    drive(60, 4)
    drive(120, 7)
    assert [e.kind for e in monitor.events] == ["tired"]
    drive(90, 20)
    assert "tired" not in monitor.since


RULES = json.loads((Path(__file__).parent / "monitor_cases.json").read_text())


@pytest.mark.parametrize("case", RULES["cases"], ids=lambda case: case["name"])
def test_same_rules_as_in_the_browser(case):
    """frontend/src/test/monitor.test.ts plays the same file."""
    monitor, time = Monitor(), 0.0
    for seconds, values in case["steps"]:
        for _ in range(round(seconds * RULES["pictures_per_second"])):
            result = monitor.add(Frame(round(time, 3), **(RULES["normal"] | values)))
            time += 1 / RULES["pictures_per_second"]
    found = result | {"events": [e.kind for e in monitor.events]}
    for name, value in case["expected"].items():
        assert found[name] == (pytest.approx(value, abs=0.011) if name == "perclos" else value), (
            name
        )


def test_break_after_two_hours():
    monitor = Monitor()
    for second in range(7202):
        result = monitor.add(Frame(second, ear=0.3))
    assert result["needs_break"] and result["level"] == "awake"
