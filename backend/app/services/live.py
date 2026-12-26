"""The drives that are running now. They live in memory and are saved to the database every few
seconds and at the end. The application is one process, so a dictionary is enough."""

import time
from collections import deque
from dataclasses import dataclass, field
from statistics import median
from threading import Lock
from uuid import UUID

import cv2
import numpy as np

from app.core.errors import AppError
from app.db.models import Drive, DriveEvent
from app.ml import eyes, faces, measure
from app.services.monitor import Frame, Monitor

SAVE_EVERY, FORGET_AFTER = 10, 120  # seconds
MAX_SIDE = 640
OUTLINES = (*measure.EYES.values(), measure.MOUTH)  # the browser draws these


@dataclass
class LiveDrive:
    user_id: UUID
    monitor: Monitor = field(default_factory=Monitor)
    face: faces.Face | None = None  # in the last picture
    times: deque = field(default_factory=lambda: deque(maxlen=200))
    saved_at: float = field(default_factory=time.monotonic)
    used_at: float = field(default_factory=time.monotonic)
    lock: Lock = field(default_factory=Lock)


live: dict[UUID, LiveDrive] = {}


def read_image(data: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) if data else None
    if image is None or min(image.shape[:2]) < 60:
        raise AppError("Send the camera picture as JPEG.")
    scale = min(MAX_SIDE / max(image.shape[:2]), 1)
    return cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


def measure_face(image: np.ndarray, last: faces.Face | None, seconds: float):
    """The face and the numbers for the monitor."""
    face = faces.track_face(image, last)
    if face is None:
        return None, Frame(seconds, face=False)
    points, (pitch, yaw) = face.points, measure.head_angles(face)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    crops = [measure.crop_eye(gray, points, side, eyes.SIZE) for side in measure.EYES]
    ratios = [measure.aspect_ratio(points, numbers) for numbers in measure.EYES.values()]
    return face, Frame(
        seconds,
        ear=float(np.mean(ratios)),
        closed=float(np.mean(eyes.closed_probability(crops))),
        mouth=measure.aspect_ratio(points, measure.MOUTH),
        pitch=pitch,
        yaw=yaw,
    )


def check_picture(drive: LiveDrive, data: bytes, seconds: float) -> dict:
    with drive.lock:  # two pictures of one drive must not overtake each other
        start = time.perf_counter()
        image = read_image(data)
        drive.face, frame = measure_face(image, drive.face, seconds)
        result = drive.monitor.add(frame)
        milliseconds = (time.perf_counter() - start) * 1000
        drive.times.append(milliseconds)
        drive.used_at = time.monotonic()
        outlines = []
        if drive.face is not None:
            share = drive.face.points / (
                image.shape[1],
                image.shape[0],
            )  # 0 to 1, for any screen size
            outlines = [share[list(numbers)].round(4).tolist() for numbers in OUTLINES]
        return result | {"outlines": outlines, "milliseconds": round(milliseconds, 1)}


def copy_results(live_drive: LiveDrive, drive: Drive) -> None:
    monitor = live_drive.monitor
    drive.seconds = round(monitor.seconds, 1)
    drive.frames, drive.blinks, drive.alarms = monitor.frames, monitor.blinks, monitor.alarms
    drive.highest_perclos = round(monitor.highest_perclos, 4)
    drive.points = list(monitor.points)
    drive.milliseconds = round(median(live_drive.times), 1) if live_drive.times else None
    drive.yawns = sum(e.kind == "yawn" for e in monitor.events)
    drive.events = [
        DriveEvent(kind=e.kind, start=e.start, seconds=e.seconds) for e in monitor.events
    ]
    live_drive.saved_at = time.monotonic()


def forget_old_drives() -> None:
    """A closed browser window never says goodbye."""
    now = time.monotonic()
    for key in [k for k, d in live.items() if now - d.used_at > FORGET_AFTER]:
        live.pop(key, None)
