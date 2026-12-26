import type { Tone } from "../components/ui";
import type { AlarmKind, Judgement } from "./monitor";

export type Level = "calibrating" | "awake" | "tired" | "alarm" | "no_face";
export type Outline = [number, number][]; // points from 0 to 1

export type Result = Judgement & { outlines: Outline[] };

export type Drive = {
  id: string;
  source: "camera" | "video" | "example";
  started_at: string;
  ended_at: string | null;
  seconds: number;
  blinks: number;
  alarms: number;
  yawns: number;
  highest_perclos: number;
};

export type DriveEvent = { kind: string; start: number; seconds: number };

export type DriveDetail = Drive & {
  frames: number;
  milliseconds: number | null;
  points: { time: number; perclos: number }[];
  events: DriveEvent[];
};

export const PERCLOS_LIMIT = 0.15;

export const percent = (value: number, digits = 0) =>
  `${(value * 100).toFixed(digits)}%`;

/** 75 -> "1:15", 3700 -> "1:01:40" */
export function clock(seconds: number) {
  const total = Math.floor(seconds);
  const parts = [Math.floor(total / 60) % 60, total % 60].map((n) =>
    String(n).padStart(2, "0"),
  );
  const hours = Math.floor(total / 3600);
  return hours
    ? `${hours}:${parts.join(":")}`
    : `${Number(parts[0])}:${parts[1]}`;
}

export const levels: Record<
  Level,
  { title: string; text: string; tone: Tone }
> = {
  calibrating: {
    title: "Look at the road",
    text: "The app learns how open your eyes are. This takes 4 seconds.",
    tone: "accent",
  },
  awake: { title: "Awake", text: "Your eyes are open.", tone: "success" },
  tired: {
    title: "You are tired",
    text: "Stop at the next safe place and rest for 20 minutes.",
    tone: "warning",
  },
  alarm: {
    title: "Wake up!",
    text: "Your eyes were closed or your head was down.",
    tone: "danger",
  },
  no_face: {
    title: "No face",
    text: "Turn the camera to your face and check the light.",
    tone: "neutral",
  },
};

/** What the driver did wrong, for the alarm */
export const reasons: Record<AlarmKind, { title: string; text: string }> = {
  eyes_closed: { title: "Wake up!", text: "Your eyes were closed." },
  head_down: { title: "Wake up!", text: "Your head was down." },
  looking_away: {
    title: "Look at the road!",
    text: "Your head was turned to the side.",
  },
};

export const events: Record<string, { title: string; tone: Tone }> = {
  eyes_closed: { title: "Eyes closed", tone: "danger" },
  head_down: { title: "Head down", tone: "danger" },
  looking_away: { title: "Looking away", tone: "danger" },
  tired: { title: "Tired", tone: "warning" },
  yawn: { title: "Yawn", tone: "warning" },
  no_face: { title: "No face", tone: "neutral" },
};

export const sources = { camera: "Camera", video: "Video", example: "Example" };
