# Drowsiness Detection: Real-Time Driver Safety using Deep Learning

The camera of a phone, tablet or laptop watches the driver. The app measures eyes, mouth and head about ten
times per second, rings an alarm when the eyes stay closed, the head falls or the driver looks away, and says when it is
time for a break. All of this happens on the device: no picture is sent, and the alarm works without a connection.

![Start page](docs/screenshots/start.png)

| Live drive with alarm | Drive report | Dashboard |
| --- | --- | --- |
| ![Live drive with alarm](docs/screenshots/live.png) | ![Drive report](docs/screenshots/drive.png) | ![Dashboard](docs/screenshots/dashboard.png) |

## Features

- **Live monitoring** in the browser with camera, own video file or the demo video. Also as a guest, without an account.
- **Three neural networks run on the device** (ONNX Runtime Web). The alarm works in a tunnel, and nobody else gets the pictures.
- **Drives are not lost without a connection:** they wait in the browser (IndexedDB) and are sent later, each one exactly once.
- **Two methods, one decision:** eye aspect ratio (EAR) from 478 face points and an own CNN that looks at the eyes.
- **Five signs with clear limits:** closed eyes, head down, looking away, PERCLOS over one minute, yawns. After two hours the app asks for a break.
- **Calibration:** the first 4 seconds teach the app how open the eyes of this person are.
- **Alarm** with sound and vibration, and the screen stays on.
- **Old device?** The server can check the pictures instead. Python and TypeScript have the same rules, and one shared file of cases tests both.
- **Reports:** PERCLOS chart and event list per drive, alarms by time of day.
- Users, audit log, notifications, dark theme.

## Machine learning results

**Face and points.** BlazeFace finds the face, the MediaPipe landmark model finds 478 points with depth. Both are
Google models (Apache 2.0) that I converted to ONNX. I did not train them.

**Eye state (own CNN).** Four convolution blocks, 80,849 weights, trained on 16,047 eye pictures of three kinds.

| Test | Whole faces | Infrared camera | Phone |
| --- | --- | --- | --- |
| Eyes | 628 | 954 | 363 |
| Correct | 94.9% | 99.9% | 99.7% |
| Closed eyes found | 96.4% | 100.0% | 99.4% |
| Open eyes called closed | 5.2% | 0.2% | 0.0% |

**What was wrong before.** The first network had 99.7% in the infrared test, but in ordinary photos of whole faces it
called 8.2% of the open eyes closed and found 92.9% of the closed ones. The training pictures were too sharp.
Now the training also has eyes cut out of whole faces, exactly as the app does it. Photos with closed eyes are rare, so
the training pulls the upper lid of an open eye down with the face points. The test has only real closed eyes, and
every picture was looked at one by one. The result is 5.2% and 96.4%.

**Everybody is tested once.** Four people are a small test. So the network was trained five times, and every one of
16 people was in the test once, always with a network that did not know this person: 98.8% correct. For 15 people it is
99.9% or more. The 16th person wears glasses with reflections in the dark, and there the network finds only 53% of the closed eyes.

**Be honest about this:** the whole-face test has only 56 closed eyes (28 people), so its first number can be some percent
too high or too low. The phone pictures have no person number, so the same person can be in training and test. In a real
car there are also shadows, sunglasses and movement.

**Whole system.** The demo video has five blinks and two long closures at known times. The app finds all seven and
gives no false alarm, on the server and in the browser. This is one video of a computer-generated face, not a road test.

**Same numbers in the browser.** On 30 pictures of this video the eye opening in the browser and in Python differs by at
most 0.005 and the head angle by at most 0.3 degrees.

**Speed.** One picture takes about 71 ms in the browser (one processor core of the test computer, no GPU), enough
for 10 per second. The server needs about 14 ms plus the time for the network.

## Technology

| Part | Used |
| --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS, TanStack Query, Vite |
| Backend | Python 3.13, Flask, SQLAlchemy 2, Alembic, Pydantic |
| Database | MySQL 8.4 |
| Machine learning | TensorFlow and Keras (training), ONNX Runtime (prediction), OpenCV |
| Networks in the browser | ONNX Runtime Web (WebAssembly) |
| Without a connection | Service worker and IndexedDB |
| Camera and alarm | getUserMedia, Canvas, Web Audio, Vibration and Wake Lock API |
| Testing | Pytest with a real MySQL, Vitest, Playwright |
| Delivery | Docker, Docker Compose, GitHub Actions |

## Architecture

```mermaid
flowchart LR
  subgraph Phone, tablet or laptop
    C[Camera] --> F[BlazeFace: where is the face?]
    F --> L[478 face points with depth]
    L --> E[EAR, mouth, head angle]
    L --> N[Own CNN: eye open or closed?]
    E --> M[Monitor: rules with time limits]
    N --> M
    M --> S[Sound, vibration, screen]
    M -->|every 10 s| O[(IndexedDB)]
  end
  O -->|numbers only, as soon as there is a connection| A[Flask API]
  A --> D[(MySQL)]
  C -.->|old device: JPEG pictures| A
```

The browser chooses the number of a drive (a UUID), so sending it twice changes nothing. The server counts blinks and
alarms again from the list of events. On an old device the browser can send pictures to the server instead: there the state of a
running drive lives in the memory of the one server process.

## Database

```mermaid
erDiagram
  USERS ||--o{ DRIVES : makes
  DRIVES ||--o{ DRIVE_EVENTS : has
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REFRESH_TOKENS : has
  USERS ||--o{ AUDIT_LOGS : causes
```

## Run it

### With Docker (easiest)

```bash
cp .env.example .env
```

Fill in `JWT_SECRET`, `MYSQL_PASSWORD` and `DEMO_PASSWORD` in `.env`, then:

```bash
docker compose up --build -d
```

```bash
docker compose exec app python -m app.cli seed
```

Open http://localhost:8000. Demo accounts: `driver@example.com` and `admin@example.com`.

### On a phone, tablet or another computer

1. Connect both devices to the same Wi-Fi and open **Settings** in the app.
2. Type the IP address of the computer (Windows: `ipconfig`, Linux: `hostname -I`) and scan the QR code with the phone.
3. The phone opens `https://<IP address>:8406`. The first time it warns about the certificate, because the
   computer made it itself: choose "Advanced" and continue.

The layout changes with the screen: a bar at the bottom on phones, a menu button on tablets, a fixed menu on laptops.
"Add to Home Screen" puts the app on the phone. A real installation with an offline copy needs a trusted certificate,
so it works on `localhost` and after a deployment. A browser test opens every page in five sizes, from 360 to 1920 pixels.
If the phone finds no page, allow port 8406 in the firewall of the computer.

### Without Docker

You need Python 3.13, Node 22 and MySQL 8. Create a database called `drowsiness-detection` and set
`DATABASE_URL` and `JWT_SECRET` in `.env`.

```bash
cd backend && python -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt
```

```bash
alembic upgrade head && python -m app.cli seed && flask --app app.main run --port 8000 --debug
```

In a second terminal:

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173.

### Environment variables

| Name | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | MySQL address |
| `JWT_SECRET` | yes | At least 32 random characters |
| `ENVIRONMENT` | no | `production` turns on secure cookies (needs HTTPS) |
| `DEMO_PASSWORD` | no | Password for the demo accounts |

## Tests

```bash
cd backend && pytest
```

```bash
cd frontend && npm test
```

```bash
cd frontend && BASE_URL=http://localhost:8000 DEMO_PASSWORD=your-demo-password npm run e2e
```

`pytest` needs a MySQL server at `root:mysql@127.0.0.1:3306` (or set
`TEST_DATABASE_URL`). See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for the last results.

## API

Main routes (all start with `/api/v1`):

| Method and path | What |
| --- | --- |
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Sessions |
| `PUT /drives/{uuid}` | Save a drive that was checked on the device, can be repeated |
| `POST /drives` | Start a drive that the server checks |
| `POST /drives/{id}/frames?seconds=` | Check one JPEG, returns level, values and outlines |
| `POST /drives/{id}/stop` | Finish and save |
| `GET /drives`, `GET, DELETE /drives/{id}` | History and report |
| `GET /dashboard?offset=` | Totals of 30 days in local time |
| `GET /model-card` | Test results of the CNN |
| `/admin/users`, `/admin/audit` | Administration |

## Train the model again

The trained models are in `backend/app/ml/artifacts`. To train the eye CNN again, install `tensorflow` and `tf2onnx`,
clone [the picture collection](https://github.com/Adiraj001/DeepLearning-Drowsiness-Detection) and run in `backend/`.
`faces.csv` is a list of photos with whole faces (columns path, group, split, closed):

```bash
python -m ml.prepare_eyes <folder>
```

```bash
python -m ml.prepare_faces <faces.csv>
```

```bash
python -m ml.train_eyes
```

```bash
python -m ml.train_eyes people
```

`python -m ml.make_demo_video ../frontend/public/demo.webm` makes the demo video again (needs `imageio-ffmpeg`).

## Deploy and publish

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/GITHUB.md](docs/GITHUB.md). More about the
decisions is in [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md).

## License

MIT for the code. BlazeFace and the landmark model: Apache 2.0 (Google MediaPipe). The eye pictures (MRL Eye Dataset and others) are for research and are not part of this repository. The face in the demo was made by StyleGAN2 and is not a real person; use it for non-commercial work only.
