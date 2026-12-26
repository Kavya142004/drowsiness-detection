import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../lib/api";
import {
  keepDrive,
  newId,
  sendDrives,
  waitingDrives,
  type WaitingDrive,
} from "../lib/outbox";

const drive = (changes: Partial<WaitingDrive>): WaitingDrive => ({
  id: "a",
  user_id: "asha",
  source: "camera",
  started_at: "2026-01-01T10:00:00Z",
  is_finished: true,
  seconds: 60,
  frames: 600,
  blinks: 9,
  highest_perclos: 0.1,
  milliseconds: 30,
  points: [],
  events: [],
  ...changes,
});
const put = vi.spyOn(api, "put");

beforeEach(async () => {
  put.mockReset().mockImplementation(async (path) => ({ id: path }) as never);
  await sendDrives("asha");
  await sendDrives("ravi");
  put.mockClear();
});

describe("drives without a connection", () => {
  it("wait until the server answers", async () => {
    await keepDrive(drive({}));
    put.mockRejectedValueOnce(new ApiError(0, "No connection"));
    expect(await sendDrives("asha")).toEqual([]);
    expect(await waitingDrives("asha")).toHaveLength(1);
    expect(await sendDrives("asha")).toHaveLength(1);
    expect(await waitingDrives("asha")).toEqual([]);
    expect(put.mock.lastCall?.[1]).not.toHaveProperty("user_id");
  });

  it("belong to one person", async () => {
    await keepDrive(drive({}));
    expect(await sendDrives("ravi")).toEqual([]);
    expect(await waitingDrives("asha")).toHaveLength(1);
  });

  it("are closed when the tab was closed in the middle", async () => {
    await keepDrive(drive({ is_finished: false }));
    await sendDrives("asha"); // it is still running, maybe in another tab
    expect(put.mock.lastCall?.[1]).toMatchObject({ is_finished: false });
    expect(await waitingDrives("asha")).toHaveLength(1);
    const later = Date.now() + 61_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    await sendDrives("asha");
    vi.mocked(Date.now).mockRestore();
    expect(put.mock.lastCall?.[1]).toMatchObject({ is_finished: true });
    expect(await waitingDrives("asha")).toEqual([]);
  });

  it("do not block the others when one is wrong", async () => {
    await keepDrive(drive({}));
    await keepDrive(drive({ id: "b" }));
    put.mockRejectedValueOnce(new ApiError(422, "Wrong"));
    expect(await sendDrives("asha")).toHaveLength(1);
    expect(await waitingDrives("asha")).toEqual([]);
  });

  it("have ids like a UUID", () => {
    expect(newId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
