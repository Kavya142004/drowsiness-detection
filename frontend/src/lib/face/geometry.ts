// The same calculations as in backend/app/ml/faces.py and backend/app/ml/measure.py

export type Point = [x: number, y: number];
/** Moves, turns and scales: x' = a x + c y + e and y' = b x + d y + f (the order of canvas.setTransform) */
export type Turn = [
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
];
export type Box = { x: number; y: number; side: number };

/** `center` comes to the middle of a square with `size` pixels. */
export function turnAround(
  [x, y]: Point,
  angle: number,
  scale: number,
  size: number,
): Turn {
  const cos = Math.cos(angle) * scale;
  const sin = Math.sin(angle) * scale;
  const middle = size / 2;
  return [
    cos,
    -sin,
    sin,
    cos,
    middle - cos * x - sin * y,
    middle + sin * x - cos * y,
  ];
}

/** Where was this point before the turn? */
export function turnBack([a, b, c, d, e, f]: Turn, [x, y]: Point): Point {
  const area = a * d - b * c;
  return [
    (d * (x - e) - c * (y - f)) / area,
    (a * (y - f) - b * (x - e)) / area,
  ];
}

export const distance = (p: Point, q: Point) =>
  Math.hypot(p[0] - q[0], p[1] - q[1]);

// Numbers of the face points. Order: outer corner, two above, inner corner, two below.
export const EYES = [
  [33, 160, 158, 133, 153, 144],
  [263, 387, 385, 362, 380, 373],
];
export const MOUTH = [78, 81, 311, 308, 402, 178];
const [LEFT_CORNER, RIGHT_CORNER] = [33, 263];
const [FOREHEAD, CHIN, LEFT_CHEEK, RIGHT_CHEEK] = [10, 152, 234, 454];

/** Height divided by width: about 0.3 for an open eye and below 0.15 for a closed one (EAR) */
export function aspectRatio(points: Point[], numbers: number[]) {
  const p = numbers.map((n) => points[n]);
  return (
    (distance(p[1], p[5]) + distance(p[2], p[4])) / (2 * distance(p[0], p[3]))
  );
}

export function rollAngle(points: Point[]) {
  const [left, right] = [points[LEFT_CORNER], points[RIGHT_CORNER]];
  return Math.atan2(right[1] - left[1], right[0] - left[0]);
}

export function boxAround(points: Point[]): Box {
  const x = points.map((p) => p[0]);
  const y = points.map((p) => p[1]);
  const [left, right] = [Math.min(...x), Math.max(...x)];
  const [top, bottom] = [Math.min(...y), Math.max(...y)];
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    side: Math.max(right - left, bottom - top),
  };
}

/** Degrees. The third number of a face point says how far it is away. Pitch: positive is down. */
export function headAngles(points: Point[], depth: number[]) {
  const angle = (from: number, to: number) =>
    (Math.atan2(depth[to] - depth[from], distance(points[from], points[to])) *
      180) /
    Math.PI;
  return {
    pitch: angle(FOREHEAD, CHIN),
    yaw: angle(LEFT_CHEEK, RIGHT_CHEEK),
  };
}

/** Square cut-out of one eye. The eye takes half of the width, like in the training pictures. */
export function eyeTurn(points: Point[], eye: number, size: number): Turn {
  const outer = points[EYES[eye][0]];
  const inner = points[EYES[eye][3]];
  const [left, right] = eye === 0 ? [outer, inner] : [inner, outer];
  return turnAround(
    [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2],
    Math.atan2(right[1] - left[1], right[0] - left[0]),
    size / (2 * Math.max(distance(left, right), 1)),
    size,
  );
}
