# Project plan

**Problem.** Tired drivers often do not notice that they fall asleep. Cars with a driver camera are expensive.

**Solution.** A web app that turns any phone into a drowsiness monitor. It works without a connection, with rules that a person can understand and check.

**Users.** Drivers, and an administrator who manages accounts. Nobody else can see the drives of a driver.

## Functional requirements

1. Find closed eyes, a falling head, looking away, yawns and slow eyelids in live video.
2. Ring an alarm within two to three seconds of danger and repeat it until the driver looks up.
3. Work without a connection and send the drive later.
4. Learn the normal eyes and head position of each person.
5. Save a report for every drive.

## Non-functional requirements

- At least 10 pictures per second on a normal device.
- No picture leaves the device in the normal mode, and none is ever saved.
- The same decision in the browser and on the server.
- Clear message when no face is found.
- Security: Argon2 password hashes, short access tokens, rotating refresh cookies, rate limits, audit log. Data of other users answers 404.

## Two votes for closed eyes

EAR is the height of the eye divided by its width. It is fast and easy to explain, but the value depends on the
person, so it is compared with the median of the first 4 seconds. The CNN looks at the pixels and does not care
about the shape. The mean of both must be above 0.6.

## Rules instead of a second neural network

Time limits (1.5 s, 2 s, 15%) come from common practice in drowsiness research and can be explained. There was no
data to train a network for whole drives honestly.

## PERCLOS with two limits

“Tired” starts at 15% and ends below 10%. With one limit the warning switched on and off all the time.

## The networks run on the device

The first version sent every picture to the server. Then the alarm stopped in a tunnel, which is a bad place for it.
Now the same three ONNX files run in the browser. The price: the first visit loads about 9 MB, and the rules exist in
two languages.

## One file of cases for two languages

`backend/tests/monitor_cases.json` has 18 short stories (“eyes closed for 1.4 seconds: no alarm”). The Python tests and
the TypeScript tests play all of them. If somebody changes one side only, a test fails.

## The browser chooses the id

Without a connection the server cannot give a number. The browser makes a UUID and sends the whole drive with `PUT`.
If the answer gets lost and the drive is sent again, the server finds the same id and nothing is counted twice.

## Head angle from the depth of the points

The first version compared six points with an average 3D face (`cv2.solvePnP`). The angle jumped by several degrees. The
landmark network also gives a depth for each point, and two lines on the face give the angle directly. On the demo video it is
now stable to about 0.3 degrees, and the browser needs no OpenCV.

## Folder structure

```
backend/
  app/api/             Flask routes (drives.py is the main one)
  app/ml/              faces.py (points), measure.py (EAR, mouth, head), eyes.py (CNN)
  app/services/        live.py (running drives), monitor.py (the rules)
  ml/                  training of the CNN and the demo video
  ../frontend/src/lib/ face/ (networks in the browser), monitor.ts (the rules), outbox.ts (waiting drives)
  app/api/        routes: check input and owner, call services
  app/db/         tables and database session
  app/core/       settings, security, errors, cache, logging
  alembic/        database migrations
  tests/
frontend/src/     pages, components, lib, test
frontend/e2e/     browser test
```
