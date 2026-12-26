from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import cv2
import numpy as np
import pytest

from app import seed
from app.db.models import Drive
from app.ml import eyes, faces, measure
from app.services import live

FACE = (Path(__file__).parent / "face.jpg").read_bytes()  # made by StyleGAN2, not a real person


def jpeg(image) -> bytes:
    return cv2.imencode(".jpg", image)[1].tobytes()


@pytest.fixture
def face():
    return live.read_image(FACE)


@pytest.fixture
def drive(user):
    return user.post("/drives", json={}).json


def send(account, drive, seconds, data=FACE):
    path = f"/drives/{drive['id']}/frames?seconds={seconds}"
    return account.post(path, data=data, content_type="image/jpeg")


def test_measurements_of_a_face(face):
    found = faces.track_face(face)
    assert found.points.shape == (478, 2)
    left, right = (measure.aspect_ratio(found.points, n) for n in measure.EYES.values())
    assert 0.2 < left < 0.35 and abs(left - right) < 0.05
    assert measure.aspect_ratio(found.points, measure.MOUTH) < 0.1
    assert all(abs(angle) < 20 for angle in measure.head_angles(found))
    again = faces.track_face(face, found)  # without the detector
    assert np.abs(again.points - found.points).mean() < 3


@pytest.mark.parametrize("angle", [-30, 20])
def test_tilted_head_gives_the_same_numbers(face, angle):
    height, width = face.shape[:2]
    turn = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 0.7)
    normal = faces.track_face(face)
    turned = cv2.warpAffine(face, turn, (width, height))
    tilted = faces.track_face(turned, faces.track_face(turned))
    for numbers in measure.EYES.values():
        assert measure.aspect_ratio(tilted.points, numbers) == pytest.approx(
            measure.aspect_ratio(normal.points, numbers), abs=0.05
        )
    assert measure.head_angles(tilted) == pytest.approx(measure.head_angles(normal), abs=8)


def test_head_angles():
    """A flat face that is turned on purpose."""
    points, depth = np.zeros((478, 2)), np.zeros(478)
    points[measure.CHIN] = 0, 100
    points[measure.RIGHT_CHEEK] = 100, 0
    depth[measure.CHIN], depth[measure.RIGHT_CHEEK] = 100 * np.tan(np.radians(25)), -100
    assert measure.head_angles(faces.Face(points, depth)) == pytest.approx((25, -45))


def test_dark_picture_gives_the_same_answer(face):
    points = faces.track_face(face).points
    gray = cv2.cvtColor(face, cv2.COLOR_BGR2GRAY)
    dark = (gray * 0.35).astype(np.uint8)
    normal, low = (
        eyes.closed_probability([measure.crop_eye(g, points, s, 64) for s in measure.EYES])
        for g in (gray, dark)
    )
    assert max(normal) < 0.5
    assert low == pytest.approx(normal, abs=0.15)


# ---------- drives that were checked on the device ----------


@pytest.fixture
def finished():
    started = datetime.now(UTC) - timedelta(minutes=3)
    return {
        "source": "camera", "started_at": started.isoformat(), "is_finished": True, "seconds": 120.5,
        "frames": 1200, "blinks": 20, "highest_perclos": 0.12, "milliseconds": 31,
        "points": [{"time": 0, "perclos": 0}, {"time": 5, "perclos": 0.12}],
        "events": [{"kind": "looking_away", "start": 20, "seconds": 3}, {"kind": "yawn", "start": 40, "seconds": 2}],
    }  # fmt: skip


def test_drive_from_the_device(user, finished):
    path = f"/drives/{uuid4()}"
    running = user.put(path, json=finished | {"is_finished": False, "events": []}).json
    assert running["ended_at"] is None and running["alarms"] == 0
    done = user.put(path, json=finished).json
    assert (done["alarms"], done["yawns"], done["blinks"]) == (1, 1, 20) and done["ended_at"]
    # The answer was lost, so the phone sends it again
    assert user.put(path, json=finished | {"blinks": 99}).json["blinks"] == 20
    assert user.get("/drives").json["total"] == 1


def test_wrong_drives_are_refused(user, make_account, finished):
    path = f"/drives/{uuid4()}"
    future = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    assert user.put(path, json=finished | {"started_at": future}).status_code == 400
    assert user.put(path, json=finished | {"highest_perclos": 3}).status_code == 422
    event = finished["events"][0]
    assert (
        user.put(path, json=finished | {"events": [event | {"kind": "crash"}]}).status_code == 422
    )
    assert user.put(path, json=finished | {"events": [event] * 5001}).status_code == 422
    assert user.put(path, json=finished).status_code == 200
    assert make_account("other@example.com").put(path, json=finished).status_code == 404


# ---------- drives that are checked on the server ----------


def test_a_whole_drive(user, drive):
    for i in range(60):
        result = send(user, drive, i / 10).json
    assert result["level"] == "awake" and result["alarms"] == 0
    assert len(result["outlines"]) == 3 and 0 < result["outlines"][0][0][0] < 1
    done = user.post(f"/drives/{drive['id']}/stop").json
    assert done["ended_at"] and done["frames"] == 60 and done["seconds"] == 5.9
    assert user.get("/drives").json["items"][0]["id"] == drive["id"]
    assert user.get("/dashboard").json["drives"] == 1
    assert send(user, drive, 7).status_code == 404
    assert user.post(f"/drives/{drive['id']}/stop").status_code == 400


def test_no_face_becomes_an_event(user, drive):
    empty = jpeg(np.full((240, 320, 3), 90, np.uint8))
    for second in range(6):
        result = send(user, drive, second, empty).json
    assert result["level"] == "no_face" and result["outlines"] == []
    done = user.post(f"/drives/{drive['id']}/stop").json
    assert [e["kind"] for e in done["events"]] == ["no_face"]


def test_results_are_saved_while_driving(user, drive, monkeypatch):
    monkeypatch.setattr(live, "SAVE_EVERY", 0)
    send(user, drive, 1)
    live.live.clear()  # the server stops
    assert user.get(f"/drives/{drive['id']}").json["frames"] == 1
    assert user.post(f"/drives/{drive['id']}/stop").json["frames"] == 1


def test_wrong_pictures(user, drive):
    assert send(user, drive, 1, b"hello").status_code == 400
    assert send(user, drive, 1, b"").status_code == 400
    assert send(user, drive, -1).status_code == 422
    assert send(user, drive, 1, b"x" * 3_000_000).status_code == 413


def test_drives_are_private(user, make_account, drive):
    other = make_account("other@example.com")
    path = f"/drives/{drive['id']}"
    assert send(other, drive, 1).status_code == 404
    assert other.get(path).status_code == 404
    assert other.post(f"{path}/stop").status_code == 404
    assert other.delete(path).status_code == 404
    assert user.delete(path).status_code == 204
    assert user.get(path).status_code == 404


def test_old_drives_are_forgotten(user, drive, monkeypatch):
    monkeypatch.setattr(live, "FORGET_AFTER", -1)
    user.post("/drives", json={"source": "video"})
    assert len(live.live) == 1


def test_alarms_by_local_hour(user, db):
    started = datetime(2026, 7, 1, 20, 40, tzinfo=UTC)  # 02:10 in India, on the next day
    db.add(
        Drive(user_id=user.id, source="camera", started_at=datetime.now(UTC), alarms=2, seconds=60)
    )
    db.add(Drive(user_id=user.id, source="camera", started_at=started, alarms=9, seconds=60))
    db.commit()
    result = user.get("/dashboard", query_string={"offset": 330}).json
    india = datetime.now(UTC) + timedelta(minutes=330)
    assert result["hours"] == [{"hour": india.hour, "seconds": 60, "alarms": 2}]  # not the old one
    assert user.get("/dashboard", query_string={"offset": 9999}).status_code == 422


def test_demo_data(client, db):
    assert len(seed.run(db, "a-long-demo-password")) == 2
    drives = db.query(Drive).all()
    assert len(drives) == 7 and all(d.source == "example" for d in drives)
    assert sum(d.alarms for d in drives) > 0 and max(d.highest_perclos for d in drives) < 0.6
