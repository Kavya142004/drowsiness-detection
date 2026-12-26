// The face detector returns values for 896 fixed places in the picture. This file turns them into one box.
import type { Box } from "./geometry";

const SIZE = 128;
const MIN_SCORE = 0.6;

/** Centers from 0 to 1: a 16 x 16 grid with 2 places in each cell and an 8 x 8 grid with 6 */
function makePlaces() {
  const places: [number, number][] = [];
  for (const [grid, perCell] of [
    [16, 2],
    [8, 6],
  ])
    for (let y = 0; y < grid; y++)
      for (let x = 0; x < grid; x++)
        for (let i = 0; i < perCell; i++)
          places.push([(x + 0.5) / grid, (y + 0.5) / grid]);
  return places;
}
export const PLACES = makePlaces();

/** The largest face: the driver is closer to the camera than a passenger. */
export function largestFace(
  boxes: Float32Array,
  scores: Float32Array,
  pictureSide: number,
): Box | null {
  const valuesPerPlace = boxes.length / PLACES.length;
  let best: Box | null = null;
  PLACES.forEach(([x, y], i) => {
    if (1 / (1 + Math.exp(-scores[i])) < MIN_SCORE) return;
    const [dx, dy, width, height] = boxes.subarray(i * valuesPerPlace);
    const side = (Math.max(width, height) / SIZE) * pictureSide;
    if (!best || side > best.side)
      best = {
        x: (x + dx / SIZE) * pictureSide,
        y: (y + dy / SIZE) * pictureSide,
        side,
      };
  });
  return best;
}
