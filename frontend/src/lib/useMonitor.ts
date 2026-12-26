import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import type { Drive, DriveDetail, Result } from "./drive";
import { Analyzer, loadNetworks } from "./face/analyzer";
import { Monitor } from "./monitor";
import { keepDrive, newId, sendDrives, type WaitingDrive } from "./outbox";
import { createSound } from "./sound";

/** Where do the networks run? "server" is for old phones and needs a connection. */
export type Place = "device" | "server";
export type Source = { kind: "camera" } | { kind: "video"; url: string };
type Status = "idle" | "starting" | "running" | "saving";

const PAUSE = 100; // milliseconds between two pictures, so about 10 per second
const WIDTH = 480;
const SAVE_EVERY = 10_000; // milliseconds

const wait = (time: number) =>
  new Promise((resolve) => setTimeout(resolve, time));

function drawPicture(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  canvas.width = WIDTH;
  canvas.height = Math.round((WIDTH * video.videoHeight) / video.videoWidth);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
}

const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No picture"))),
      "image/jpeg",
      0.8,
    ),
  );

async function openSource(video: HTMLVideoElement, source: Source) {
  if (source.kind === "camera") {
    if (!navigator.mediaDevices)
      throw new Error("The camera needs HTTPS or localhost.");
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: 640, height: 480 },
    });
  } else {
    video.srcObject = null;
    video.src = source.url;
  }
  await video.play();
}

function closeSource(video: HTMLVideoElement) {
  video.pause();
  const stream = video.srcObject as MediaStream | null;
  stream?.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
}

function explain(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "The browser may not use the camera. Allow it in the address bar.";
  if (name === "NotFoundError")
    return "No camera found. You can try the demo video.";
  if (name === "NotSupportedError")
    return "The browser cannot play this video. Try an MP4 or WebM file.";
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** One picture in, the judgement out. */
type Checker = (canvas: HTMLCanvasElement, seconds: number) => Promise<Result>;
export type Finished = {
  drive: Drive | null; // null: it could not be sent yet
  result: DriveDetail;
};

/**
 * Checks about ten pictures per second while a drive is running.
 * `userId` is null for a guest. Then nothing is saved.
 */
export function useMonitor(
  userId: string | null,
  onFinished: (finished: Finished) => void,
) {
  const video = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [delay, setDelay] = useState(0); // from taking the picture to the answer
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");

  const stop = () => {
    stopped.current = true;
  };
  useEffect(() => stop, []); // leaving the page ends the drive

  async function start(source: Source, place: Place) {
    const element = video.current!;
    const sound = createSound();
    stopped.current = false;
    setError("");
    setResult(null);
    setOffline(false);
    setStatus("starting");
    let finish: (() => Promise<Finished | null>) | null = null;
    try {
      const networks = place === "device" ? await loadNetworks() : null;
      await openSource(element, source);
      const session = networks
        ? checkHere(new Analyzer(networks), source)
        : await checkOnServer(source);
      finish = session.finish;
      const lock = await navigator.wakeLock
        ?.request("screen")
        .catch(() => null); // keep the screen on
      setStatus("running");
      await watch(element, source, session.check, sound);
      await lock?.release();
    } catch (problem) {
      setError(explain(problem));
    } finally {
      closeSource(element);
      sound.close();
    }
    setStatus("saving");
    const finished = await finish?.().catch(() => null);
    setStatus("idle");
    if (finished) onFinished(finished);
  }

  /** The networks run in this browser. Only the numbers of the drive go to the server. */
  function checkHere(analyzer: Analyzer, source: Source) {
    const monitor = new Monitor();
    const id = newId();
    const startedAt = new Date().toISOString();
    const times: number[] = [];
    let savedAt = performance.now();

    const collect = (isFinished: boolean): WaitingDrive => ({
      id,
      user_id: userId ?? "",
      source: source.kind,
      started_at: startedAt,
      is_finished: isFinished,
      seconds: monitor.seconds,
      frames: monitor.frames,
      blinks: monitor.blinks,
      highest_perclos: monitor.highestPerclos,
      milliseconds: times.toSorted((a, b) => a - b)[times.length >> 1] ?? null,
      points: monitor.points,
      events: monitor.events,
    });
    const check: Checker = async (canvas, seconds) => {
      const begin = performance.now();
      const { frame, outlines } = await analyzer.analyze(canvas, seconds);
      const judgement = monitor.add(frame);
      const now = performance.now();
      times.push(now - begin);
      if (times.length > 200) times.shift();
      if (userId && now - savedAt > SAVE_EVERY) {
        savedAt = now;
        void keepDrive(collect(false))
          .then(() => sendDrives(userId))
          .catch(() => undefined); // the alarm is more important, we try again in ten seconds
      }
      return { ...judgement, outlines };
    };
    const finish = async (): Promise<Finished> => {
      const last = collect(true);
      let drive: Drive | null = null;
      if (userId) {
        await keepDrive(last);
        // Twice, because the first answer can belong to a request with older numbers that was still on its way
        for (let i = 0; i < 2 && !drive?.ended_at; i++)
          drive = (await sendDrives(userId)).find((d) => d.id === id) ?? null;
      }
      const alarms = monitor.count("eyes_closed", "head_down", "looking_away");
      const result = {
        ...last,
        alarms,
        yawns: monitor.count("yawn"),
        ended_at: null,
      };
      return { drive, result };
    };
    return { check, finish };
  }

  /** The server checks every picture and forgets it. */
  async function checkOnServer(source: Source) {
    const { id } = await api.post<Drive>("/drives", { source: source.kind });
    const check: Checker = async (canvas, seconds) =>
      api.post<Result>(
        `/drives/${id}/frames?seconds=${seconds.toFixed(2)}`,
        await toJpeg(canvas),
      );
    const finish = async () => {
      const result = await api.post<DriveDetail>(`/drives/${id}/stop`);
      return { drive: result, result };
    };
    return { check, finish };
  }

  async function watch(
    element: HTMLVideoElement,
    source: Source,
    check: Checker,
    sound: ReturnType<typeof createSound>,
  ) {
    const canvas = document.createElement("canvas");
    const begin = performance.now();
    while (!stopped.current && !element.ended) {
      const now = performance.now();
      const seconds =
        source.kind === "camera" ? (now - begin) / 1000 : element.currentTime;
      try {
        drawPicture(element, canvas);
        const answer = await check(canvas, seconds);
        setResult(answer);
        setDelay(performance.now() - now);
        setOffline(false);
        sound.ready(answer.level);
        sound.play(answer.level);
      } catch (problem) {
        // Without a connection we try again. All other errors end the drive.
        if (!(problem instanceof ApiError) || problem.status !== 0)
          throw problem;
        setOffline(true);
        sound.play("offline");
        await wait(1000);
      }
      await wait(Math.max(PAUSE - (performance.now() - now), 0));
    }
  }

  return { video, status, result, delay, offline, error, start, stop };
}
