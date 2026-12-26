import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { levels, percent, type Level, type Outline } from "../lib/drive";
import { Outlines } from "./drive";
import { cx } from "./ui";

type Moment = {
  time: number;
  level: Level;
  openness: number;
  outlines: Outline[];
};
const LIMIT = 0.6;

/** The demo video with saved results of the real detector (backend/ml/make_demo_video.py). */
export function DemoPlayer() {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const { data: moments = [] } = useQuery({
    queryKey: ["demo"],
    queryFn: async (): Promise<Moment[]> => (await fetch("/demo.json")).json(),
    staleTime: Infinity,
  });
  useEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.current?.play().catch(() => undefined); // the browser may forbid it, then it stays a picture
    }
    const timer = setInterval(
      () => setTime(video.current?.currentTime ?? 0),
      80,
    );
    return () => clearInterval(timer);
  }, []);

  const index = Math.max(
    moments.findLastIndex((m) => m.time <= time),
    0,
  );
  const now = moments[index];
  const length = moments.at(-1)?.time ?? 1;
  const line = moments.map(
    (m) => `${(m.time / length) * 100},${40 - Math.min(m.openness, 1.1) * 34}`,
  );
  return (
    <figure>
      <div className="relative overflow-hidden rounded-t-card">
        <video
          ref={video}
          src="/demo.webm"
          muted
          loop
          playsInline
          className="block aspect-4/3 w-full"
        />
        {now && (
          <Outlines outlines={now.outlines} closed={now.openness < LIMIT} />
        )}
        {now && (
          <p
            className={cx(
              "absolute bottom-3 left-3 rounded-control px-4 py-2 text-xl font-bold",
              now.level === "alarm"
                ? "bg-[#c22f31] text-white"
                : "bg-[#0b1118]/85 text-[#e6eef4]",
            )}
          >
            {levels[now.level].title}
          </p>
        )}
      </div>
      <div className="rounded-b-card bg-[#16222d] px-4 py-3">
        <p className="flex justify-between text-sm">
          <span>Eyes open</span>
          <b className="tabular-nums">
            {now ? percent(Math.min(now.openness, 1)) : ""}
          </b>
        </p>
        <svg
          viewBox="0 0 100 42"
          preserveAspectRatio="none"
          className="mt-1 h-16 w-full"
          aria-hidden
        >
          <polyline
            points={line.join(" ")}
            fill="none"
            stroke="#3d5569"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={line.slice(0, index + 1).join(" ")}
            fill="none"
            stroke="#5fe3f7"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </figure>
  );
}
