import {
  clock,
  events,
  levels,
  reasons,
  type DriveEvent,
  type Outline,
  type Result,
} from "../lib/drive";
import { Badge, cx } from "./ui";

/** Eyes and mouth drawn over the video. The points go from 0 to 1. */
export function Outlines({
  outlines,
  closed,
}: {
  outlines: Outline[];
  closed: boolean;
}) {
  return (
    <svg
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full"
      aria-hidden
    >
      {outlines.map((points, i) => (
        <polygon
          key={i}
          points={points.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke={closed && i < 2 ? "#ff5a52" : "#5fe3f7"}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

const panelStyles: Record<string, string> = {
  calibrating: "bg-accent-soft text-accent-ink",
  awake: "bg-success-soft text-success-ink",
  tired: "bg-warning-soft text-warning-ink",
  alarm: "bg-danger text-white",
  no_face: "bg-hover text-ink",
};

export function LevelPanel({
  level,
  reason,
}: Pick<Result, "level" | "reason">) {
  const { title, text } = reason ? reasons[reason] : levels[level];
  return (
    <div
      role={level === "alarm" ? "alert" : "status"}
      className={cx("rounded-card px-6 py-5", panelStyles[level])}
    >
      <p className="text-4xl font-extrabold">{title}</p>
      <p className="mt-1.5 text-lg">{text}</p>
    </div>
  );
}

/** A bar from 0 to 100% with a mark for the limit. */
export function Meter({
  label,
  value,
  limit,
  bad,
  text,
}: {
  label: string;
  value: number;
  limit: number;
  bad: boolean;
  text: string;
}) {
  const width = `${Math.min(Math.max(value, 0), 1) * 100}%`;
  return (
    <div>
      <div className="flex justify-between gap-3">
        <span>{label}</span>
        <b className="tabular-nums">{text}</b>
      </div>
      <div
        className="relative mt-1.5 h-3 overflow-hidden rounded-sm bg-hover"
        role="meter"
        aria-label={label}
        aria-valuenow={Math.round(value * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cx("h-full", bad ? "bg-danger" : "bg-accent")}
          style={{ width }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-ink"
          style={{ left: `${limit * 100}%` }}
        />
      </div>
    </div>
  );
}

export function EventList({ items }: { items: DriveEvent[] }) {
  if (items.length === 0)
    return <p className="text-muted">Nothing happened. Good drive.</p>;
  return (
    <ul className="max-h-96 divide-y divide-line overflow-y-auto">
      {items.map((event, i) => (
        <li key={i} className="flex items-center gap-4 py-2.5">
          <span className="w-14 tabular-nums text-muted">
            {clock(event.start)}
          </span>
          <Badge tone={events[event.kind]?.tone}>
            {events[event.kind]?.title ?? event.kind}
          </Badge>
          <span className="ml-auto tabular-nums">
            {event.seconds.toFixed(1)} s
          </span>
        </li>
      ))}
    </ul>
  );
}
