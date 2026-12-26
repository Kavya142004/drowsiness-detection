"""Demo data: a driver, an administrator and drives of the last three weeks.

One drive is a real check of the demo video. The others are examples: random but realistic
measurements that go through the real rules of the monitor. The app marks them as examples."""

import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

import cv2
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.models import Drive, User
from app.services.live import LiveDrive, check_picture, copy_results
from app.services.monitor import Frame

# days ago, hour in India, minutes, how sleepy (0 to 1)
EXAMPLES = [(1, 14, 42, 0.8), (2, 9, 35, 0.0), (4, 22, 55, 0.9), (6, 18, 28, 0.2),
            (9, 6, 50, 0.6), (13, 14, 65, 0.7), (17, 11, 30, 0.1)]  # fmt: skip
INDIA = timedelta(hours=5, minutes=30)


def example_drive(user: User, minutes: int, sleepy: float, rng: random.Random) -> LiveDrive:
    """Five frames in two seconds. A sleepy driver closes the eyes more often near the end."""
    drive = LiveDrive(user.id)
    time, closed_until, yawn_until = 0.0, 0.0, 0.0
    while time < minutes * 60:
        tiredness = sleepy * time / (minutes * 60)
        if time > 10 and time > closed_until + 4:
            if rng.random() < 0.004 * tiredness:
                closed_until = time + rng.uniform(1.6, 3)
            elif rng.random() < 0.12 * (1 + tiredness):
                closed_until = time + 0.3 + 0.5 * tiredness  # a blink
            if rng.random() < 0.006 * tiredness:
                yawn_until = time + rng.uniform(1.5, 3)
        closed = time < closed_until
        drive.monitor.add(
            Frame(
                time,
                ear=rng.gauss(0.08 if closed else 0.28, 0.01),
                closed=0.97 if closed else 0.03,
                mouth=0.7 if time < yawn_until else 0.05,
                pitch=rng.gauss(0, 2),
            )
        )
        time += 0.4
    return drive


def video_drive(user: User, path: Path) -> LiveDrive:
    drive, capture, number = LiveDrive(user.id), cv2.VideoCapture(str(path)), 0
    while (picture := capture.read())[0]:
        if number % 2 == 0:
            jpeg = cv2.imencode(".jpg", picture[1])[1].tobytes()
            check_picture(drive, jpeg, number / capture.get(cv2.CAP_PROP_FPS))
        number += 1
    return drive


def run(db: Session, password: str) -> list[str]:
    password_hash = hash_password(password)
    driver = User(email="driver@example.com", full_name="Asha Driver", role="driver")
    admin = User(email="admin@example.com", full_name="Ravi Admin", role="admin")
    for user in (driver, admin):
        user.password_hash = password_hash
        db.add(user)
    db.flush()

    rng, now = random.Random(6), datetime.now(UTC)
    drives = []
    for days, hour, minutes, sleepy in EXAMPLES:
        day = (now + INDIA - timedelta(days=days)).replace(hour=hour, minute=12, second=0)
        drives.append((day - INDIA, "example", example_drive(driver, minutes, sleepy, rng)))
    static = get_settings().static_dir  # only set when the built frontend is there
    if static and (video := static / "demo.webm").exists():
        drives.append((now - timedelta(minutes=5), "video", video_drive(driver, video)))
    for started, source, result in drives:
        drive = Drive(user_id=driver.id, source=source, started_at=started)
        copy_results(result, drive)
        drive.ended_at = started + timedelta(seconds=drive.seconds)
        db.add(drive)
    db.commit()
    return [driver.email, admin.email]
