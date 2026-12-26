# Development progress

| Phase | Status |
| --- | --- |
| 1 Planning and architecture | Done |
| 2 Frontend | Done |
| 3 Backend | Done |
| 4 Database | Done |
| 5 Machine learning | Done |
| 6 Security and performance | Done |
| 7 Testing | Done |
| 8 Docker | Done. Online deployment: **not done**, needs your hosting account |
| 9 Documentation | Done. Publishing: `docs/GITHUB.md` |
| 10 Resume and interview | Done |

## Last test run

| Tests | Result |
| --- | --- |
| Backend (Pytest, MySQL 8.4) | 71 passed |
| Frontend (Vitest) | 48 passed |
| Browser (Playwright, against the Docker container) | 7 passed |
| Docker image | builds, container is healthy, migrations and seed work |

## Version 2: weak points and what was done

| Weak point | Change | Result |
| --- | --- | --- |
| The eye network was tested only with sharp pictures | New training with eyes from whole faces and synthetic closed lids, new test with whole faces | false “closed” 8.2% to 5.2%, closed eyes found 92.9% to 96.4% |
| Only four people in the test by person | Five trainings, everybody is tested once | 98.8% correct with 16 people |
| No alarm without a connection, pictures went to the server | All three networks run in the browser, drives wait in IndexedDB | browser test: alarm while offline, the drive arrives later |
| Looking away was not noticed, the head angle jumped | Head angle from the depth of the points, alarm after 2.5 seconds | shared cases for Python and TypeScript |
| Only a website for a laptop | Layouts for phone, tablet and large screens, installable app, vibration, HTTPS in the home network with QR code (needed for the camera) | every page tested in five sizes |

## Known limits

- No password reset by email (needs a mail provider).
- The rules were tested with short videos and invented measurements, not in a real car.
- Tested in a browser on a computer in phone and tablet sizes, not on a real phone. An old phone can be too slow for 10 pictures per second.
- Glasses in the dark are the weak spot: for one of 16 people, with reflections on the glasses, only 53% of the closed eyes were found. Sunglasses hide the eyes completely.
- Looking down at a phone can look like closed eyes. It is dangerous too, but the reason on the screen is then wrong.
- The test with whole faces has only 28 faces with closed eyes.
- Phones stop the camera when the app is in the background or the screen is off.
- The GitHub Actions workflow had not run on GitHub yet when this was written. The linter, the tests and the Docker build were run by hand.

## Next step

Publish to GitHub and deploy (see `docs/GITHUB.md` and `docs/DEPLOYMENT.md`).
