"""Turns the points of a face into a few numbers: how open are the eyes and the mouth, and where does
the head point?"""

import cv2
import numpy as np

from app.ml.faces import Face

# Numbers of the face points. Order: outer corner, two above, inner corner, two below.
EYES = {
    "left": (33, 160, 158, 133, 153, 144),
    "right": (263, 387, 385, 362, 380, 373),
}
MOUTH = (78, 81, 311, 308, 402, 178)
FOREHEAD, CHIN, LEFT_CHEEK, RIGHT_CHEEK = 10, 152, 234, 454


def aspect_ratio(points: np.ndarray, numbers: tuple[int, ...]) -> float:
    """Height divided by width. For eyes this is the "eye aspect ratio" (EAR, Soukupova and Cech
    2016): about 0.3 for an open eye and below 0.15 for a closed one."""
    p = points[list(numbers)]
    height = np.linalg.norm(p[1] - p[5]) + np.linalg.norm(p[2] - p[4])
    return float(height / (2 * np.linalg.norm(p[0] - p[3])))


def head_angles(face: Face) -> tuple[float, float]:
    """Pitch and yaw in degrees: how far is the chin behind the forehead, and one cheek behind the
    other one? A positive pitch means that the head is down."""

    def angle(start: int, end: int) -> float:
        width = np.linalg.norm(face.points[end] - face.points[start])
        return float(np.degrees(np.arctan2(face.depth[end] - face.depth[start], width)))

    return angle(FOREHEAD, CHIN), angle(LEFT_CHEEK, RIGHT_CHEEK)


def crop_eye(gray: np.ndarray, points: np.ndarray, side: str, size: int) -> np.ndarray:
    """Square picture of one eye, turned so that both corners are level."""
    outer, inner = points[EYES[side][0]], points[EYES[side][3]]
    left, right = (outer, inner) if side == "left" else (inner, outer)
    x, y = right - left
    center = (left + right) / 2
    # The eye takes half of the width, like in the training pictures.
    scale = size / (2 * max(float(np.hypot(x, y)), 1))
    turn = cv2.getRotationMatrix2D(center.tolist(), float(np.degrees(np.arctan2(y, x))), scale)
    turn[:, 2] += size / 2 - center
    return cv2.warpAffine(gray, turn, (size, size), borderMode=cv2.BORDER_REPLICATE)
