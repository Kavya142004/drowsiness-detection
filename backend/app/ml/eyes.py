"""Is an eye open or closed? A small CNN that is trained in ml/train_eyes.py."""

import json
from functools import lru_cache

import cv2
import numpy as np

from app.ml.faces import ARTIFACTS, load_session

SIZE = 64


@lru_cache
def load_eye_model():
    return load_session("eyes.onnx")


@lru_cache
def load_model_card() -> dict:
    return json.loads((ARTIFACTS / "model_card.json").read_text())


def prepare(eye: np.ndarray) -> np.ndarray:
    """Average 0 and spread 1. A dark and a bright picture of the same eye then look the same."""
    values = cv2.resize(eye, (SIZE, SIZE), interpolation=cv2.INTER_AREA).astype(np.float32)
    return ((values - values.mean()) / max(values.std(), 5))[..., None]


def closed_probability(eyes: list[np.ndarray]) -> list[float]:
    values = np.stack([prepare(eye) for eye in eyes])
    session = load_eye_model()
    result = session.run(None, {session.get_inputs()[0].name: values})[0]
    return [round(float(p), 4) for p in result[:, 0]]
