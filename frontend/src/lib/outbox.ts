// Drives that the server does not have yet. They wait in the database of the browser (IndexedDB), so a tunnel,
// a closed tab or an empty battery does not delete them. After the server has a drive, it is deleted here.
import { api, ApiError } from "./api";
import type { DriveDetail, DriveEvent } from "./drive";

export type WaitingDrive = {
  id: string;
  user_id: string; // another person can use the same device
  source: "camera" | "video";
  started_at: string;
  is_finished: boolean;
  saved_at?: number; // milliseconds, clock of this device
  seconds: number;
  frames: number;
  blinks: number;
  highest_perclos: number;
  milliseconds: number | null;
  points: DriveDetail["points"];
  events: DriveEvent[];
};

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("drowsiness", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("drives", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function inStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = action(
        database.transaction("drives", mode).objectStore("drives"),
      );
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

// A running drive is saved every ten seconds. After a minute of silence its page was closed.
const SILENCE = 60_000;

export const isOver = (drive: WaitingDrive) =>
  drive.is_finished || Date.now() - (drive.saved_at ?? 0) > SILENCE;

export const keepDrive = (drive: WaitingDrive) =>
  inStore("readwrite", (store) =>
    store.put({ ...drive, saved_at: Date.now() }),
  );
const forgetDrive = (id: string) =>
  inStore("readwrite", (store) => store.delete(id));

export async function waitingDrives(userId: string): Promise<WaitingDrive[]> {
  const all = await inStore<WaitingDrive[]>("readonly", (store) =>
    store.getAll(),
  );
  return all.filter((drive) => drive.user_id === userId);
}

let sending: Promise<DriveDetail[]> | null = null;

/** Sends everything that waits. A drive that is still running stays here, also when it runs in another tab. */
export function sendDrives(userId: string) {
  sending ??= sendAll(userId).finally(() => {
    sending = null;
  });
  return sending;
}

async function sendAll(userId: string) {
  const sent: DriveDetail[] = [];
  for (const drive of await waitingDrives(userId)) {
    const { id, user_id: _, saved_at: __, ...body } = drive;
    const isFinished = isOver(drive);
    try {
      const answer = await api.put<DriveDetail>(`/drives/${id}`, {
        ...body,
        is_finished: isFinished,
      });
      sent.push(answer);
      if (isFinished) await forgetDrive(id);
    } catch (error) {
      // 400, 404 and 422 will never work. For everything else we try again later.
      const status = error instanceof ApiError ? error.status : 0;
      if ([400, 404, 422].includes(status)) await forgetDrive(id);
      else break;
    }
  }
  return sent;
}

/** A random number as UUID. crypto.randomUUID only exists on HTTPS pages. */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
