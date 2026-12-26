# Resume and interview preparation

Read the code before you use this. If you cannot explain a line below in your own words, look at
the file that is named next to it.

## Resume entry

**Drowsiness Detection: Real-Time Driver Safety using Deep Learning** | Python, Flask, React, TypeScript, MySQL, TensorFlow/Keras, OpenCV, ONNX Runtime Web, IndexedDB, PWA, Docker

- Built a driver monitoring web app that runs three neural networks in the browser (ONNX Runtime Web), so the alarm works offline and no picture leaves the device; results differ from the Python version by less than 0.01 in eye opening.
- Found that a 99.7% accurate eye CNN failed on ordinary faces and retrained it in Keras with face crops and synthetic closed eyelids: false “closed” answers fell from 8.2% to 5.2% and found closed eyes rose from 92.9% to 96.4%; 98.8% accuracy in a test by person with 16 people.
- Designed an explainable alarm logic (closed eyes, head angle, looking away, yawns, PERCLOS with hysteresis) in Python and TypeScript, tested with one shared set of cases, and offline storage with exactly-once upload to a Flask and MySQL API (126 automated tests).

## 60-second explanation

"Drowsiness Detection turns a phone or laptop into a driver monitor. Everything runs in the browser: one network
finds the face, a second one finds 478 points, and I calculate the eye aspect ratio, the mouth opening and the head
angle. My own small CNN looks at the eyes as a second opinion. Clear rules decide: closed for 1.5 seconds means alarm,
closed for 15% of the last minute means take a break. No picture leaves the device, and the alarm works in a tunnel.
The drive waits in IndexedDB and goes to my Flask API later. The part I learned most from: my first CNN had 99.7%, but
in photos of whole faces it called 8% of the open eyes closed. I added such pictures to the training and now it is
5%. It was not tested in a real car, and I say that clearly."

## Architecture in short

Camera, canvas, `analyzer.ts` (three networks), `geometry.ts` (numbers), `monitor.ts` decides. `outbox.ts` keeps the
drive and sends it to `PUT /drives/<id>`. The same steps exist in Python: `faces.py`, `measure.py`, `eyes.py`, `monitor.py`.

## 20 questions and answers

1. **What is EAR?** Eye aspect ratio: two vertical distances of the eye divided by two times the width. Open eyes give about 0.25 to 0.3, closed ones below 0.1 (`measure.py`).
2. **Why is one fixed EAR limit not enough?** Eyes are different, and glasses change the points. I take the median of the first 4 seconds and compare with it.
3. **Why also a CNN?** EAR depends on exact points. The CNN looks at the pixels. If one of them is wrong, the other one can stop a false alarm.
4. **Describe your CNN.** Input 64 x 64 grey, four blocks of convolution, batch normalisation, ReLU and pooling, then flatten, dropout and one sigmoid output. It has 80,849 weights.
5. **How did you split the data?** By person for the infrared pictures. In a second test I trained five times, so that each of the 16 people was in the test once: 98.8%. For the phone pictures I do not know the person, so I say that this test is too easy.
6. **You had 99.7%. Why did you train again?** The test had the same sharp pictures as the training. I checked the network with eyes from ordinary photos and 8.2% of the open eyes were called closed. A high number in a test that is too easy means nothing.
7. **Where did the closed eyes for the training come from?** I moved the upper lid of open eyes down with the face points (`close_eyes`). For the test I used only real closed eyes, because a network can also learn to find my trick.
8. **What is PERCLOS?** The share of time in the last minute with closed eyes. It is a common measure for tiredness in research.
9. **What is hysteresis?** Two limits: the warning starts at 15% and ends below 10%, so it does not flicker around one value.
10. **How do you find the head angle?** The landmark network gives a depth for each point. The line from forehead to chin gives up and down, the line from ear to ear gives left and right (`head_angles`). I use the difference to the start.
11. **How do neural networks run in a browser?** ONNX Runtime Web is ONNX Runtime compiled to WebAssembly. My page loads the three ONNX files and gives them the pixels of a canvas. The service worker keeps the files, so it also starts without a connection.
12. **How do you know that both versions agree?** I gave 30 pictures of the demo video to both and compared the numbers. For the rules there is one JSON file with 18 cases that both test suites play.
13. **How is a drive sent exactly once?** The browser chooses the id. `PUT` with the same id replaces the drive instead of adding another one, so I can repeat it until an answer comes.
14. **Is it private?** The pictures stay in the memory of the browser. The server gets only numbers. Every query filters by the user.
15. **How does login work?** The server checks the Argon2 hash and returns a short access token (JWT) that stays in memory, plus a refresh token in an HttpOnly cookie. JavaScript cannot read that cookie, so an XSS bug cannot steal it (`api/auth.py`).
16. **What is refresh token rotation?** Every use returns a new refresh token, and the old one ends 30 seconds later. The 30 seconds are needed because a page can be reloaded before the new cookie arrives. Without them, a fast double reload signed the user out, which I found while testing.
17. **How do you stop a user from reading data of others?** Every query filters by owner. A foreign ID gives 404, not 403, so nobody learns that it exists. There are tests for this.
18. **Why MySQL and not MongoDB?** The data has clear relations and I need foreign keys, transactions and grouped queries.
19. **Where are the rate limits stored?** In memory, in `core/cache.py`. The app runs as one process with 8 threads, so that is enough. With more processes I would move them to Redis.
20. **What does Alembic do?** It keeps schema changes as versioned files, so each database can move to the current version with `alembic upgrade head`.

## Questions about devices

- **How does the app work on different devices?** One React app with responsive Tailwind classes. Phones get a bar at the bottom, tablets a menu button, laptops a fixed menu. `frontend/e2e/devices.spec.ts` opens every page in five sizes and fails when something is too wide.
- **What makes it installable?** A manifest with name and icons, and a service worker (`frontend/public/sw.js`) that keeps the files of the app. It never saves answers of the API, because they can hold personal data.
- **Why is there a Caddy container?** Browsers give the camera, the sensors and the service worker only to HTTPS or `localhost`. Caddy makes a certificate for the home network and passes the requests to the app.

## Challenges and solutions

| Challenge | Solution |
| --- | --- |
| The first eye data set had only three people | Changed to a set with 16 people and split by person |
| The MediaPipe package did not run in the small Docker image | Converted its models to ONNX and wrote the steps around them with NumPy |
| The alarm stopped without a connection | All networks and rules run in the browser, the server only stores the drives |
| The angle of the head jumped by several degrees | Calculated it from the depth of the points instead of an average 3D face |
| “Tired” switched on and off around the limit | Second, lower limit to end the state |
| No permission to show real faces in a public demo | A computer-generated face with eyelids moved by the landmarks |

## Possible improvements

- More training pictures of people with glasses in the dark.
- Collect videos from real drivers with permission and measure missed and false alarms per hour.
- Infrared camera for the night.
- WebGPU for new phones, which should be several times faster.
