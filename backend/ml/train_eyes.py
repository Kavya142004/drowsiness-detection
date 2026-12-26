"""Trains the CNN that says if an eye is closed, exports it to ONNX and tests it.

    python -m ml.train_eyes          (about 10 minutes on 4 CPU cores)
    python -m ml.train_eyes people   (the fair test: every person is in the test once, 5 trainings)

A small network from zero is enough here: the pictures are small, gray and always show one eye.
"""

import os

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

import json
import sys
import time
from datetime import date

import cv2
import keras
import numpy as np
import onnx
import pandas as pd
import tensorflow as tf
from keras import layers
from sklearn.metrics import accuracy_score, confusion_matrix, roc_auc_score
from sklearn.model_selection import GroupKFold

from app.ml import eyes
from app.ml.eyes import SIZE, prepare
from app.ml.faces import ARTIFACTS

EPOCHS = 20
PEOPLE_TEST = ARTIFACTS / "people_test.json"


def load_all() -> tuple[pd.DataFrame, np.ndarray]:
    """Three sources: infrared pictures, phone pictures and eyes that were cut out of whole faces."""
    data = pd.read_csv("ml/eyes.csv")
    face_data = pd.read_csv("ml/face_eyes.csv").assign(source="face")
    pictures = [cv2.imread(path, cv2.IMREAD_GRAYSCALE) for path in data["path"]]
    pictures += list(np.load("ml/face_eyes.npz")["pictures"])
    return pd.concat([data, face_data], ignore_index=True), np.stack([prepare(p) for p in pictures])


def make_worse(pictures: tf.Tensor, truth: tf.Tensor, weight: tf.Tensor):
    """Like a cheap camera far away: small, soft and noisy pictures. The size is different for each batch."""
    size = tf.random.uniform([], 14, SIZE + 1, tf.int32)
    small = tf.image.resize(pictures, (size, size), "area")
    worse = tf.image.resize(small, (SIZE, SIZE), "bilinear")
    worse += tf.random.normal(tf.shape(worse)) * tf.random.uniform([], 0, 0.3)
    mean, variance = tf.nn.moments(worse, (1, 2, 3), keepdims=True)
    return (worse - mean) / tf.sqrt(variance + 1e-3), truth, weight


def build_model() -> keras.Model:
    change = keras.Sequential(
        [layers.RandomFlip("horizontal"), layers.RandomRotation(0.06, fill_mode="nearest"),
         layers.RandomTranslation(0.12, 0.12, fill_mode="nearest"),
         layers.RandomZoom((-0.3, 0.25), fill_mode="nearest"), layers.GaussianNoise(0.15)]
    )  # fmt: skip
    model = keras.Sequential([keras.Input((SIZE, SIZE, 1)), change])
    for filters in (16, 32, 64, 96):
        model.add(layers.Conv2D(filters, 3, padding="same", use_bias=False))
        model.add(layers.BatchNormalization())
        model.add(layers.ReLU())
        model.add(layers.MaxPooling2D())
    model.add(layers.Flatten())
    model.add(layers.Dropout(0.5))
    model.add(layers.Dense(1, activation="sigmoid"))
    return model


def export(model: keras.Model) -> None:
    # Without the random changes, they are only for training.
    plain = keras.Sequential([keras.Input((SIZE, SIZE, 1)), *model.layers[1:]])
    plain.predict(np.zeros((1, SIZE, SIZE, 1), np.float32), verbose=0)
    path = str(ARTIFACTS / "eyes.onnx")
    plain.export(path, format="onnx", verbose=False)
    file = onnx.load(path)
    del file.graph.input[1:]
    onnx.save(file, path)


def score(truth: np.ndarray, answer: np.ndarray) -> dict:
    (open_right, false_alarm), (missed, closed_right) = confusion_matrix(truth, answer > 0.5)
    return {
        "pictures": len(truth),
        "accuracy": round(float(accuracy_score(truth, answer > 0.5)), 4),
        "auc": round(float(roc_auc_score(truth, answer)), 4),
        "closed_found": round(float(closed_right / (closed_right + missed)), 4),
        "open_called_closed": round(float(false_alarm / (false_alarm + open_right)), 4),
    }


def predict(values: np.ndarray) -> np.ndarray:
    """With the exported file, exactly like the app."""
    session = eyes.load_eye_model()
    name = session.get_inputs()[0].name
    return np.concatenate(
        [
            session.run(None, {name: v})[0][:, 0]
            for v in np.array_split(values, len(values) // 500 + 1)
        ]
    )


def fit(
    data: pd.DataFrame, values: np.ndarray, epochs: int, path: str | None = None
) -> keras.Model:
    train = (data["split"] == "train").to_numpy()
    # Every source and both classes count the same.
    size = data[train].groupby(["source", "closed"])["path"].transform("size")
    weight = (train.sum() / 6 / size).to_numpy(np.float32)
    truth = data["closed"].to_numpy(np.float32)
    batches = (
        tf.data.Dataset.from_tensor_slices((values[train], truth[train], weight))
        .shuffle(int(train.sum()), seed=1).batch(64).map(make_worse, num_parallel_calls=2).prefetch(2)
    )  # fmt: skip
    model = build_model()
    model.compile(
        keras.optimizers.Adam(keras.optimizers.schedules.CosineDecay(2e-3, epochs * len(batches))),
        keras.losses.BinaryCrossentropy(label_smoothing=0.05),
        metrics=["accuracy", keras.metrics.AUC(name="auc")],
    )
    more = {}
    if path:
        check = (data["split"] == "validation").to_numpy()
        more = {"validation_data": (values[check], truth[check]),
                "callbacks": [keras.callbacks.ModelCheckpoint(path, monitor="val_loss", save_best_only=True)]}  # fmt: skip
    history = model.fit(batches, epochs=epochs, verbose=2, **more)
    if path:
        pd.DataFrame(history.history).round(4).to_csv("ml/history.csv", index_label="epoch")
    return model


def test_people(data: pd.DataFrame, values: np.ndarray) -> None:
    """Four people are a small test. Here everybody is in the test once, always with a network that never saw them."""
    infrared = (data["source"] == "infrared").to_numpy()
    answer = np.zeros(len(data), np.float32)
    folds = GroupKFold(5).split(data[infrared], groups=data[infrared]["person"])
    for _, test in folds:
        rows = np.flatnonzero(infrared)[test]
        split = (
            data["split"].where(data["split"] != "validation", "train").where(~infrared, "train")
        )
        split.iloc[rows] = "test"
        split[(data["source"] != "infrared") & (data["split"] == "test")] = "test"
        model = fit(data.assign(split=split), values, 8)
        answer[rows] = model.predict(values[rows], verbose=0)[:, 0]
    rows = data[infrared].assign(answer=answer[infrared])
    right = (
        rows.assign(right=(rows["answer"] > 0.5) == rows["closed"])
        .groupby("person")["right"]
        .mean()
    )
    truth = rows["closed"].to_numpy(np.float32)
    result = score(truth, rows["answer"].to_numpy()) | {
        "people": len(right),
        "worst_person": round(float(right.min()), 4),
    }
    PEOPLE_TEST.write_text(json.dumps(result, indent=1))
    print(right.round(3).to_dict(), result)


def main() -> None:
    keras.utils.set_random_seed(4)
    data, values = load_all()
    if sys.argv[1:] == ["people"]:
        test_people(data, values)
        return
    model = fit(data, values, EPOCHS, "ml/eyes.keras")
    export(keras.models.load_model("ml/eyes.keras"))
    eyes.load_eye_model.cache_clear()
    test = data[data["split"] == "test"]
    one = [np.zeros((SIZE, SIZE), np.uint8)] * 2
    start = time.perf_counter()
    for _ in range(200):
        eyes.closed_probability(one)
    card = {
        "version": date.today().isoformat(),
        "weights": model.count_params(),
        "training_pictures": int((data["split"] == "train").sum()),
        "milliseconds": round((time.perf_counter() - start) * 5, 2),
        "test": {
            source: score(rows["closed"].to_numpy(np.float32), predict(values[rows.index]))
            for source, rows in test.groupby("source")
        },
    }
    if PEOPLE_TEST.exists():
        card["people"] = json.loads(PEOPLE_TEST.read_text())
    (ARTIFACTS / "model_card.json").write_text(json.dumps(card, indent=1))
    print(json.dumps(card, indent=1))


if __name__ == "__main__":
    main()
