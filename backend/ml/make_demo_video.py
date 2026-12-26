"""Makes the demo video of the app from one computer-generated face (tests/face.jpg).

The person does not exist. We move the upper eyelids down with the points of the face, so the video
shows blinks and closed eyes at known times. Needs: pip install imageio-ffmpeg

    python -m ml.make_demo_video ../frontend/public/demo.webm
"""

import json
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import cv2
import imageio_ffmpeg
import numpy as np

from app.ml import faces
from app.services.live import LiveDrive, check_picture

FPS, SECONDS, WIDTH, HEIGHT = 15, 30, 640, 480
CLOSED = [(6, 6.2), (8, 8.2), (10, 13), (15, 15.2), (18, 21), (24, 24.2), (26, 26.2)]  # from, to
UPPER = {"left": (33, 246, 161, 160, 159, 158, 157, 173, 133),
         "right": (362, 398, 384, 385, 386, 387, 388, 466, 263)}  # fmt: skip
LOWER = {"left": (33, 7, 163, 144, 145, 153, 154, 155, 133),
         "right": (362, 382, 381, 380, 374, 373, 390, 249, 263)}  # fmt: skip


def close_eyes(image: np.ndarray, points: np.ndarray, share: float) -> np.ndarray:
    """share 0: as in the picture, 1: closed. The skin above the eye is stretched over it."""
    rows, columns = np.indices(image.shape[:2], dtype=np.float32)
    source = rows.copy()
    for side in UPPER:
        up, low = points[list(UPPER[side])], points[list(LOWER[side])]
        room = 0.55 * abs(up[-1, 0] - up[0, 0])  # the skin above the eye that gets longer
        first, last = sorted((up[0, 0], up[-1, 0]))
        for x in range(int(max(first, 0)), int(min(last, image.shape[1] - 2)) + 1):
            top = np.interp(x, up[:, 0], up[:, 1])
            bottom = np.interp(x, low[:, 0], low[:, 1]) + 1
            lid = top + share * max(bottom - top, 0)
            start = max(top - room, 0)
            y = np.arange(int(start), min(int(lid) + 1, image.shape[0]))
            source[y, x] = start + (y - start) * (top - start) / max(lid - start, 1)
    return cv2.remap(image, columns, source, cv2.INTER_LINEAR)


def main() -> None:
    face = cv2.imread("tests/face.jpg")
    points = faces.track_face(face).points
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
        "-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0", "-pix_fmt", "yuv420p", sys.argv[1],
    ]  # fmt: skip
    encoder = subprocess.Popen(command, stdin=subprocess.PIPE)
    share = 0.0
    for number in range(FPS * SECONDS):
        time = number / FPS
        target = 1.0 if any(start <= time < end for start, end in CLOSED) else 0.0
        share += np.clip(target - share, -0.5, 0.5)
        picture = close_eyes(face, points, share)
        # A real head is never completely still.
        move = cv2.getRotationMatrix2D((300, 300), 1.5 * np.sin(time * 0.9), 0.8)
        move[:, 2] += (20 + 6 * np.sin(time * 0.6), -60 + 4 * np.sin(time * 1.3))
        frame = cv2.warpAffine(picture, move, (WIDTH, HEIGHT), borderMode=cv2.BORDER_REPLICATE)
        encoder.stdin.write(frame.tobytes())
    encoder.stdin.close()
    encoder.wait()
    save_results(sys.argv[1])


def save_results(video: str) -> None:
    """Runs the real detector on the video. The start page shows these results over the video."""
    capture, drive, results = cv2.VideoCapture(video), LiveDrive(uuid4()), []
    for number in range(FPS * SECONDS):
        _, frame = capture.read()
        if number % 2 == 0:
            jpeg = cv2.imencode(".jpg", frame)[1].tobytes()
            result = check_picture(drive, jpeg, number / FPS)
            openness = result["ear"] / result["open_ear"] if result["open_ear"] else 1
            results.append(
                {
                    "time": round(number / FPS, 2),
                    "level": result["level"],
                    "openness": round(openness, 2),
                    "outlines": np.round(result["outlines"], 3).tolist(),
                }
            )
    Path(video).with_suffix(".json").write_text(json.dumps(results, separators=(",", ":")))


if __name__ == "__main__":
    main()
