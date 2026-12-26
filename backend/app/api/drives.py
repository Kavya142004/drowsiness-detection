import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from flask import Blueprint, g, jsonify, request
from pydantic import AwareDatetime, BaseModel
from pydantic import Field as Limits
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import login_required, paginate, read_body, read_query
from app.api.schemas import ApiModel
from app.core.cache import check_rate_limit
from app.core.errors import AppError, NotFound
from app.db.models import Drive, DriveEvent, User
from app.db.session import get_db
from app.ml import eyes
from app.services import live
from app.services.monitor import ALARMS

bp = Blueprint("drives", __name__)


DAY = 24 * 3600
Seconds = Annotated[float, Limits(ge=0, le=DAY)]
Share = Annotated[float, Limits(ge=0, le=1)]


class DriveIn(BaseModel):
    source: Literal["camera", "video"] = "camera"


class PointIn(BaseModel):
    time: Seconds
    perclos: Share


class EventIn(BaseModel):
    kind: Literal["eyes_closed", "head_down", "looking_away", "yawn", "tired", "no_face"]
    start: Seconds
    seconds: Seconds


class DriveResultIn(BaseModel):
    """A drive that was checked on the device of the driver. Only numbers, never pictures."""

    source: Literal["camera", "video"] = "camera"
    started_at: AwareDatetime
    is_finished: bool
    seconds: Seconds
    frames: int = Limits(ge=0, le=5_000_000)
    blinks: int = Limits(ge=0, le=1_000_000)
    highest_perclos: Share
    milliseconds: float | None = Limits(default=None, ge=0, le=60_000)
    points: list[PointIn] = Limits(max_length=DAY // 5 + 1)
    events: list[EventIn] = Limits(max_length=5000)


class FrameQuery(BaseModel):
    seconds: float = Limits(ge=0, le=24 * 3600)  # since the start of the drive


class DashboardQuery(BaseModel):
    offset: int = Limits(default=0, ge=-840, le=840)  # minutes between UTC and the user's clock


class DriveOut(ApiModel):
    id: uuid.UUID
    source: str
    started_at: datetime
    ended_at: datetime | None
    seconds: float
    blinks: int
    alarms: int
    yawns: int
    highest_perclos: float


class EventOut(ApiModel):
    kind: str
    start: float
    seconds: float


class DriveDetail(DriveOut):
    frames: int
    milliseconds: float | None
    points: list[dict]
    events: list[EventOut]


def get_drive(db: Session, user: User, drive_id: uuid.UUID) -> Drive:
    drive = db.get(Drive, drive_id)
    if drive is None or drive.user_id != user.id:
        raise NotFound("Drive not found.")
    return drive


@bp.post("/drives")
@login_required
def start_drive():
    check_rate_limit(f"drive:{g.user.id}", 60, 3600)
    live.forget_old_drives()
    drive = Drive(user_id=g.user.id, source=read_body(DriveIn).source)
    get_db().add(drive)
    get_db().commit()
    live.live[drive.id] = live.LiveDrive(g.user.id)
    return jsonify(DriveOut.model_validate(drive)), 201


@bp.put("/drives/<uuid:drive_id>")
@login_required
def save_drive(drive_id: uuid.UUID):
    """The device chooses the id and sends the drive again until it gets an answer. So a drive that arrives twice
    after a bad connection still exists only once."""
    check_rate_limit(f"save:{g.user.id}", 600, 3600)
    db, body = get_db(), read_body(DriveResultIn)
    if body.started_at > datetime.now(UTC) + timedelta(minutes=5):
        raise AppError("The drive starts in the future. Check the clock of your device.")
    drive = db.get(Drive, drive_id)
    if drive is None:
        drive = Drive(
            id=drive_id, user_id=g.user.id, started_at=body.started_at, source=body.source
        )
        db.add(drive)
    elif drive.user_id != g.user.id:
        raise NotFound("Drive not found.")
    elif drive.ended_at is not None:
        return jsonify(DriveDetail.model_validate(drive))  # it was already complete
    for name in ("seconds", "frames", "blinks", "highest_perclos", "milliseconds"):
        setattr(drive, name, getattr(body, name))
    drive.points = [p.model_dump() for p in body.points]
    drive.events = [DriveEvent(**e.model_dump()) for e in body.events]
    drive.alarms = sum(e.kind in ALARMS for e in body.events)
    drive.yawns = sum(e.kind == "yawn" for e in body.events)
    if body.is_finished:
        drive.ended_at = drive.started_at + timedelta(seconds=drive.seconds)
    db.commit()
    return jsonify(DriveDetail.model_validate(drive))


@bp.post("/drives/<uuid:drive_id>/frames")
@login_required
def add_frame(drive_id: uuid.UUID):
    """Checks one camera picture (JPEG in the body). The picture is not saved."""
    running = live.live.get(drive_id)
    if running is None or running.user_id != g.user.id:
        raise NotFound("This drive is not running.")
    result = live.check_picture(running, request.get_data(), read_query(FrameQuery).seconds)
    if time.monotonic() - running.saved_at > live.SAVE_EVERY:
        live.copy_results(running, get_drive(get_db(), g.user, drive_id))
        get_db().commit()
    return result


@bp.post("/drives/<uuid:drive_id>/stop")
@login_required
def stop_drive(drive_id: uuid.UUID):
    db = get_db()
    drive = get_drive(db, g.user, drive_id)
    if drive.ended_at is not None:
        raise AppError("This drive is already finished.")
    if running := live.live.pop(drive_id, None):
        live.copy_results(running, drive)
    drive.ended_at = datetime.now(UTC)
    db.commit()
    return jsonify(DriveDetail.model_validate(drive))


@bp.get("/drives")
@login_required
def list_drives():
    query = select(Drive).where(Drive.user_id == g.user.id).order_by(Drive.started_at.desc())
    return paginate(query, DriveOut)


@bp.get("/drives/<uuid:drive_id>")
@login_required
def read_drive(drive_id: uuid.UUID):
    return jsonify(DriveDetail.model_validate(get_drive(get_db(), g.user, drive_id)))


@bp.delete("/drives/<uuid:drive_id>")
@login_required
def delete_drive(drive_id: uuid.UUID):
    db = get_db()
    db.delete(get_drive(db, g.user, drive_id))
    db.commit()
    live.live.pop(drive_id, None)
    return "", 204


@bp.get("/dashboard")
@login_required
def dashboard():
    """Totals of the last 30 days and alarms per hour of the day in local time."""
    db = get_db()
    mine = (
        Drive.user_id == g.user.id,
        Drive.started_at >= datetime.now(UTC) - timedelta(days=30),
    )
    drives, seconds, alarms, yawns = db.execute(
        select(func.count(), func.sum(Drive.seconds), func.sum(Drive.alarms), func.sum(Drive.yawns))
        .where(*mine)
    ).one()  # fmt: skip
    offset = read_query(DashboardQuery).offset
    hour = func.hour(func.timestampadd(text("MINUTE"), offset, Drive.started_at)).label("hour")
    hours = db.execute(
        select(hour, func.sum(Drive.seconds), func.sum(Drive.alarms)).where(*mine).group_by("hour")
    )
    return {
        "drives": drives,
        "seconds": float(seconds or 0),
        "alarms": int(alarms or 0),
        "yawns": int(yawns or 0),
        "hours": [{"hour": h, "seconds": float(s), "alarms": int(a)} for h, s, a in hours],
    }


@bp.get("/model-card")
@login_required
def read_model_card():
    return eyes.load_model_card()
