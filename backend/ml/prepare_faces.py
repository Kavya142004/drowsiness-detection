"""Makes eye pictures from whole faces, cut out in exactly the same way as in the app.

    python -m ml.prepare_faces <faces.csv>      (columns: path, group, split, closed)

The first network was trained with sharp pictures of single eyes. In whole faces the eyes are small and soft, and it
called 8% of the open eyes in the test closed. So these pictures are added to the training. Real faces with closed eyes are rare,
because people delete them. Here the upper eyelid of an open eye is pulled down with the points of the face.
The test uses only real closed eyes. All its pictures were looked at one by one and marked as open or closed.
"""

import sys

import cv2
import numpy as np
import pandas as pd

from app.ml import faces, measure
from app.ml.eyes import SIZE
from ml.make_demo_video import close_eyes

MIN_EAR = 0.22  # both eyes are open for sure


def cut(image: np.ndarray, points: np.ndarray) -> list[np.ndarray]:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return [measure.crop_eye(gray, points, side, SIZE) for side in measure.EYES]


def read_face(path: str) -> tuple[np.ndarray, np.ndarray] | None:
    image = cv2.imread(path)
    if image is None:
        return None
    scale = min(640 / max(image.shape[:2]), 1)
    image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    face = faces.track_face(image)
    return None if face is None else (image, face.points)


def main() -> None:
    luck = np.random.default_rng(1)
    pictures, rows = [], []
    for row in pd.read_csv(sys.argv[1]).itertuples():
        found = read_face(row.path)
        if found is None:
            continue
        image, points = found
        ratios = [measure.aspect_ratio(points, numbers) for numbers in measure.EYES.values()]
        if row.split != "test" and min(ratios) < MIN_EAR:
            continue
        versions = [(image, row.closed)]
        if row.split != "test":
            versions.append((close_eyes(image, points, luck.uniform(0.85, 1)), 1))
        for picture, closed in versions:
            for eye in cut(picture, points):
                pictures.append(eye)
                rows.append(
                    {"closed": closed, "split": row.split, "group": row.group, "path": row.path}
                )
    np.savez_compressed("ml/face_eyes.npz", pictures=np.stack(pictures))
    data = pd.DataFrame(rows)
    data.to_csv("ml/face_eyes.csv", index=False)
    print(data.groupby(["split", "closed"]).size())


if __name__ == "__main__":
    main()
