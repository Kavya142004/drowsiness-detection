"""Finds a face and its 478 points with two MediaPipe models that were converted to ONNX.

1. Face detector (BlazeFace): where is the face? It looks at 896 fixed places ("anchors") and
   returns a score and a box for each one.
2. Face landmarks: 478 points on the eyes, mouth and outline of the face.

The detector is only needed for the first frame, or when the face was lost. After that the points of
the last frame already say where the face is. This makes a frame about twice as fast.
"""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
import onnxruntime

ARTIFACTS = Path(__file__).parent / "artifacts"
MIN_FACE_SCORE = 0.6
DETECTOR_SIZE, LANDMARK_SIZE = 128, 256
LEFT_EYE_CORNER, RIGHT_EYE_CORNER = 33, 263  # numbers of points on the face


@dataclass
class Face:
    points: np.ndarray  # 478 times (x, y) in pixels
    depth: np.ndarray  # how far each point is away, in pixels. Smaller is closer to the camera


def load_session(name: str) -> onnxruntime.InferenceSession:
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2  # small models do not get faster with more threads
    return onnxruntime.InferenceSession(
        ARTIFACTS / name, options, providers=["CPUExecutionProvider"]
    )


@lru_cache
def load_detector() -> onnxruntime.InferenceSession:
    return load_session("face_detector.onnx")


@lru_cache
def load_landmarker() -> onnxruntime.InferenceSession:
    return load_session("face_landmarks.onnx")


def make_anchors() -> np.ndarray:
    """Centers of the 896 anchors: a 16 x 16 grid with 2 per cell and an 8 x 8 grid with 6."""
    anchors = []
    for grid, per_cell in ((16, 2), (8, 6)):
        for y in range(grid):
            for x in range(grid):
                anchors += [((x + 0.5) / grid, (y + 0.5) / grid)] * per_cell
    return np.array(anchors, dtype=np.float32)


ANCHORS = make_anchors()


def detect_face(image: np.ndarray) -> np.ndarray | None:
    """Corners of the largest face as [[left, top], [right, bottom]] in pixels."""
    size = max(image.shape[:2])
    square = np.zeros((size, size, 3), np.uint8)
    square[: image.shape[0], : image.shape[1]] = image
    small = cv2.resize(square, (DETECTOR_SIZE, DETECTOR_SIZE), interpolation=cv2.INTER_AREA)
    values = cv2.cvtColor(small, cv2.COLOR_BGR2RGB).astype(np.float32) / 127.5 - 1
    boxes, scores = load_detector().run(None, {"input": values[None]})
    # The model returns scores before the sigmoid function.
    good = np.flatnonzero(1 / (1 + np.exp(-np.clip(scores[0, :, 0], -50, 50))) >= MIN_FACE_SCORE)
    if len(good) == 0:
        return None
    x, y, width, height = boxes[0, good, :4].T / DETECTOR_SIZE
    largest = width.argmax()  # the driver is closer to the camera than a passenger
    center = ANCHORS[good[largest]] + (x[largest], y[largest])
    half = np.array([width[largest], height[largest]]) / 2
    return np.stack([center - half, center + half]) * size


def find_points(image: np.ndarray, box: np.ndarray, angle: float = 0) -> Face | None:
    """478 points (x, y) in pixels. ``angle`` turns the picture so that the eyes are level."""
    center = box.mean(axis=0)
    side = (box[1] - box[0]).max() * 1.5  # the model wants some space around the face
    scale = LANDMARK_SIZE / side
    turn = cv2.getRotationMatrix2D(center.tolist(), np.degrees(angle), scale)
    turn[:, 2] += LANDMARK_SIZE / 2 - center
    crop = cv2.warpAffine(image, turn, (LANDMARK_SIZE, LANDMARK_SIZE))
    values = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    points, score, _ = load_landmarker().run(None, {"input_12": values[None]})
    if score.item() < 0.5:
        return None
    points = points.reshape(478, 3)
    flat = cv2.transform(points[None, :, :2], cv2.invertAffineTransform(turn))[0]
    return Face(flat, points[:, 2] / scale)


def track_face(image: np.ndarray, last: Face | None = None) -> Face | None:
    """The face in this frame. ``last`` is the face of the frame before."""
    if last is not None:
        face = find_points(image, box_around(last.points), roll_angle(last.points))
        if face is not None:
            return face
    box = detect_face(image)
    return None if box is None else find_points(image, box)


def box_around(points: np.ndarray) -> np.ndarray:
    return np.stack([points.min(axis=0), points.max(axis=0)])


def roll_angle(points: np.ndarray) -> float:
    x, y = points[RIGHT_EYE_CORNER] - points[LEFT_EYE_CORNER]
    return float(np.arctan2(y, x))
