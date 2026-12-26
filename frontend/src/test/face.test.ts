import { describe, expect, it, vi } from "vitest";
import { normalize } from "../lib/face/analyzer";
import { largestFace, PLACES } from "../lib/face/detector";
import {
  aspectRatio,
  boxAround,
  headAngles,
  rollAngle,
  turnAround,
  turnBack,
  type Point,
} from "../lib/face/geometry";

vi.mock("onnxruntime-web/wasm", () => ({ env: { wasm: {} } }));

const zeros = (): Point[] => Array.from({ length: 478 }, () => [0, 0]);

describe("geometry", () => {
  it("brings the center to the middle, and back", () => {
    const turn = turnAround([200, 100], 0.4, 1.5, 256);
    expect(turnBack(turn, [128, 128])).toEqual([
      expect.closeTo(200),
      expect.closeTo(100),
    ]);
    const [a, b, c, d, e, f] = turn;
    const moved: Point = [a * 230 + c * 90 + e, b * 230 + d * 90 + f];
    expect(turnBack(turn, moved)).toEqual([
      expect.closeTo(230),
      expect.closeTo(90),
    ]);
  });

  it("makes a tilted line level", () => {
    const points = zeros();
    points[33] = [10, 10];
    points[263] = [50, 50];
    expect(rollAngle(points)).toBeCloseTo(Math.PI / 4);
    const [a, b, c, d, e, f] = turnAround([30, 30], rollAngle(points), 1, 64);
    const y = (p: Point) => b * p[0] + d * p[1] + f;
    expect(y(points[33])).toBeCloseTo(y(points[263]));
    expect(a * 50 + c * 50 + e).toBeGreaterThan(32);
  });

  it("measures how open an eye is", () => {
    const eye: Point[] = [
      [0, 0],
      [10, -5],
      [20, -5],
      [30, 0],
      [20, 4],
      [10, 4],
    ];
    expect(aspectRatio(eye, [0, 1, 2, 3, 4, 5])).toBeCloseTo(0.3);
  });

  it("knows where the head points", () => {
    const points = zeros();
    const depth = points.map(() => 0);
    points[152] = [0, 100];
    points[454] = [100, 0];
    depth[152] = 100 * Math.tan((25 * Math.PI) / 180);
    depth[454] = -100;
    const { pitch, yaw } = headAngles(points, depth);
    expect(pitch).toBeCloseTo(25);
    expect(yaw).toBeCloseTo(-45);
  });

  it("puts a box around all points", () => {
    expect(
      boxAround([
        [10, 20],
        [50, 100],
      ]),
    ).toEqual({ x: 30, y: 60, side: 80 });
  });
});

describe("face detector", () => {
  it("takes the largest face, not the first one", () => {
    expect(PLACES).toHaveLength(896);
    const boxes = new Float32Array(896 * 16);
    const scores = new Float32Array(896).fill(-9);
    boxes.set([0, 0, 20, 20], 100 * 16);
    boxes.set([4, 0, 50, 64], 300 * 16);
    boxes.set([0, 0, 90, 90], 500 * 16); // too unsure
    scores[100] = scores[300] = 3;
    const face = largestFace(boxes, scores, 640);
    expect(face?.side).toBe(320);
    expect(face?.x).toBeCloseTo((PLACES[300][0] + 4 / 128) * 640);
    expect(largestFace(boxes, scores.fill(-9), 640)).toBeNull();
  });
});

describe("eye picture", () => {
  it("is the same in the dark", () => {
    const bright = Float32Array.from({ length: 64 }, (_, i) => 40 + 2 * i);
    const dark = bright.map((v) => v / 4 + 3);
    normalize(bright).forEach((v, i) =>
      expect(normalize(dark)[i]).toBeCloseTo(v, 4),
    );
  });
});
