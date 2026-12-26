// All three networks run in the browser. No picture leaves the device, and the alarm works without a connection.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import detectorUrl from "../../../../backend/app/ml/artifacts/face_detector.onnx?url";
import pointsUrl from "../../../../backend/app/ml/artifacts/face_landmarks.onnx?url";
import eyesUrl from "../../../../backend/app/ml/artifacts/eyes.onnx?url";
import type { Outline } from "../drive";
import type { Frame } from "../monitor";
import { largestFace } from "./detector";
import {
  aspectRatio,
  boxAround,
  EYES,
  eyeTurn,
  headAngles,
  MOUTH,
  rollAngle,
  turnAround,
  turnBack,
  type Box,
  type Point,
  type Turn,
} from "./geometry";

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1; // more threads need special headers from the server

const [DETECTOR, POINTS, EYE] = [128, 256, 64]; // width and height of the inputs

type Networks = Record<"detector" | "points" | "eyes", ort.InferenceSession>;
let networks: Promise<Networks> | null = null;

export function loadNetworks(): Promise<Networks> {
  networks ??= Promise.all(
    [detectorUrl, pointsUrl, eyesUrl].map((url) =>
      ort.InferenceSession.create(url),
    ),
  )
    .then(([detector, points, eyes]) => ({ detector, points, eyes }))
    .catch((error) => {
      networks = null; // try again next time
      throw error;
    });
  return networks;
}

/** Runs a network and returns the values of all its outputs. */
async function run(network: ort.InferenceSession, input: ort.Tensor) {
  const answer = await network.run({ [network.inputNames[0]]: input });
  return network.outputNames.map((name) => answer[name].data as Float32Array);
}

type Face = { points: Point[]; depth: number[] };

export class Analyzer {
  private last: Point[] | null = null;
  private readonly canvas = document.createElement("canvas");
  private readonly networks: Networks;

  constructor(networks: Networks) {
    this.networks = networks;
  }

  /** The numbers for the monitor and the outlines of eyes and mouth for the screen */
  async analyze(
    picture: HTMLCanvasElement,
    time: number,
  ): Promise<{ frame: Frame; outlines: Outline[] }> {
    const face = await this.track(picture);
    this.last = face?.points ?? null;
    if (!face)
      return {
        frame: {
          time,
          face: false,
          ear: 0,
          closed: 0,
          mouth: 0,
          pitch: 0,
          yaw: 0,
        },
        outlines: [],
      };
    const { points, depth } = face;
    const ratios = EYES.map((numbers) => aspectRatio(points, numbers));
    return {
      frame: {
        time,
        face: true,
        ear: (ratios[0] + ratios[1]) / 2,
        closed: await this.closedChance(picture, points),
        mouth: aspectRatio(points, MOUTH),
        ...headAngles(points, depth),
      },
      outlines: [...EYES, MOUTH].map((numbers) =>
        numbers.map((n): Point => [
          points[n][0] / picture.width,
          points[n][1] / picture.height,
        ]),
      ),
    };
  }

  /** The last points already say where the face is. The detector is only needed when it was lost. */
  private async track(picture: HTMLCanvasElement): Promise<Face | null> {
    if (this.last) {
      const face = await this.findPoints(
        picture,
        boxAround(this.last),
        rollAngle(this.last),
      );
      if (face) return face;
    }
    const side = Math.max(picture.width, picture.height);
    const scale = DETECTOR / side;
    const colors = this.cut(picture, [scale, 0, 0, scale, 0, 0], DETECTOR);
    const values = rgb(colors, (v) => v / 127.5 - 1);
    const [boxes, scores] = await run(
      this.networks.detector,
      new ort.Tensor("float32", values, [1, DETECTOR, DETECTOR, 3]),
    );
    const box = largestFace(boxes, scores, side);
    return box && this.findPoints(picture, box, 0);
  }

  /** 478 points. The picture is turned first, so that the eyes are level. */
  private async findPoints(
    picture: HTMLCanvasElement,
    box: Box,
    angle: number,
  ): Promise<Face | null> {
    const scale = POINTS / (box.side * 1.5); // the network wants some space around the face
    const turn = turnAround([box.x, box.y], angle, scale, POINTS);
    const values = rgb(this.cut(picture, turn, POINTS), (v) => v / 255);
    const [found, score] = await run(
      this.networks.points,
      new ort.Tensor("float32", values, [1, POINTS, POINTS, 3]),
    );
    if (score[0] < 0.5) return null;
    const points: Point[] = [];
    const depth: number[] = [];
    for (let i = 0; i < found.length; i += 3) {
      points.push(turnBack(turn, [found[i], found[i + 1]]));
      depth.push(found[i + 2] / scale);
    }
    return { points, depth };
  }

  /** Mean of both eyes, from the own network */
  private async closedChance(picture: HTMLCanvasElement, points: Point[]) {
    const values = new Float32Array(2 * EYE * EYE);
    for (const eye of [0, 1])
      values.set(
        normalize(gray(this.cut(picture, eyeTurn(points, eye, EYE), EYE))),
        eye * EYE * EYE,
      );
    const [chances] = await run(
      this.networks.eyes,
      new ort.Tensor("float32", values, [2, EYE, EYE, 1]),
    );
    return (chances[0] + chances[1]) / 2;
  }

  private cut(picture: HTMLCanvasElement, turn: Turn, size: number) {
    this.canvas.width = this.canvas.height = size; // this also makes the canvas black again
    const context = this.canvas.getContext("2d", { willReadFrequently: true })!;
    context.fillRect(0, 0, size, size);
    context.setTransform(...turn);
    context.drawImage(picture, 0, 0);
    return context.getImageData(0, 0, size, size).data;
  }
}

/** Red, green and blue without the fourth value (transparency) */
function rgb(pixels: Uint8ClampedArray, scale: (value: number) => number) {
  const values = new Float32Array((pixels.length / 4) * 3);
  for (let i = 0, j = 0; i < pixels.length; i += 4)
    for (let color = 0; color < 3; color++)
      values[j++] = scale(pixels[i + color]);
  return values;
}

function gray(pixels: Uint8ClampedArray) {
  const values = new Float32Array(pixels.length / 4);
  for (let i = 0; i < values.length; i++)
    values[i] =
      0.299 * pixels[4 * i] +
      0.587 * pixels[4 * i + 1] +
      0.114 * pixels[4 * i + 2];
  return values;
}

/** Average 0 and spread 1. A dark and a bright picture of the same eye then look the same. */
export function normalize(values: Float32Array) {
  let sum = 0;
  let squares = 0;
  for (const value of values) {
    sum += value;
    squares += value * value;
  }
  const mean = sum / values.length;
  const spread = Math.max(Math.sqrt(squares / values.length - mean ** 2), 5);
  return values.map((value) => (value - mean) / spread);
}
