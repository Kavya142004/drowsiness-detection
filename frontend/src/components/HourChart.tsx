import { cx } from "./ui";

type Hour = { hour: number; seconds: number; alarms: number };

/** 24 columns. Hours without a drive stay grey, because no alarm there means nothing. */
export function HourChart({ hours }: { hours: Hour[] }) {
  const max = Math.max(...hours.map((h) => h.alarms), 1);
  const worst = hours.reduce((a, b) => (b.alarms > a.alarms ? b : a));
  return (
    <div>
      <ul className="flex h-36 items-end gap-0.5">
        {Array.from({ length: 24 }, (_, hour) => {
          const found = hours.find((h) => h.hour === hour);
          const text = found
            ? `${hour}:00, ${found.alarms} alarms in ${Math.round(found.seconds / 60)} minutes`
            : `${hour}:00, no drive`;
          return (
            <li
              key={hour}
              title={text}
              className="flex h-full flex-1 flex-col justify-end text-center"
            >
              <span className="sr-only">{text}</span>
              {found && (
                <span aria-hidden className="text-sm tabular-nums">
                  {found.alarms}
                </span>
              )}
              <div
                className={cx("rounded-t", found ? "bg-accent" : "bg-line")}
                style={{
                  height: found ? `${4 + (found.alarms / max) * 76}%` : "3px",
                }}
              />
            </li>
          );
        })}
      </ul>
      <div
        className="mt-1 grid grid-cols-4 border-t border-line pt-1 text-sm text-muted"
        aria-hidden
      >
        {["0:00", "6:00", "12:00", "18:00"].map((time) => (
          <span key={time}>{time}</span>
        ))}
      </div>
      {worst.alarms > 0 && (
        <p className="mt-3">
          Most alarms came on drives that started between {worst.hour}:00 and{" "}
          {(worst.hour + 1) % 24}:00.
        </p>
      )}
    </div>
  );
}
