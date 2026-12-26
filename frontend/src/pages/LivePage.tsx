import { Camera, Film, Play, Square } from "lucide-react";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { EventList, LevelPanel, Meter, Outlines } from "../components/drive";
import {
  Button,
  buttonClass,
  Card,
  cx,
  FormError,
  PageHeader,
  Select,
} from "../components/ui";
import { useAuth } from "../lib/auth";
import { clock, PERCLOS_LIMIT, percent, type DriveDetail } from "../lib/drive";
import { useMonitor, type Place, type Source } from "../lib/useMonitor";

/** The same page for everybody. Works without an account and without a connection, but nothing is saved. */
export function GuestDrivePage() {
  return (
    <div className="min-h-dvh">
      <header className="bg-[#0b1118] text-[#e6eef4]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4">
          <Link to="/">
            <Brand />
          </Link>
          <Link to="/login" className="font-semibold underline">
            Sign in to save drives
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">
        <LivePage isGuest />
      </main>
    </div>
  );
}

function Summary({ drive }: { drive: DriveDetail }) {
  return (
    <Card title="Your last drive">
      <p className="mb-3">
        {clock(drive.seconds)} minutes, {drive.alarms} alarms, {drive.blinks}{" "}
        blinks
      </p>
      <EventList items={drive.events} />
    </Card>
  );
}

export function LivePage({ isGuest = false }: { isGuest?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [mirror, setMirror] = useState(false);
  const [place, setPlace] = useState<Place>("device");
  const [last, setLast] = useState<DriveDetail>();
  const monitor = useMonitor(isGuest ? null : user!.id, (finished) => {
    if (finished.drive) {
      void queries.invalidateQueries();
      navigate(`/app/drives/${finished.drive.id}`);
    } else setLast(finished.result);
  });
  const { result, status } = monitor;
  const busy = status !== "idle";

  function start(source: Source) {
    setMirror(source.kind === "camera"); // people expect a mirror, but only for themselves
    setLast(undefined);
    void monitor.start(source, place);
  }

  return (
    <>
      <PageHeader
        title="Start a drive"
        subtitle={
          place === "device"
            ? "Put the phone or laptop in front of you, a little below your face. The pictures stay on this device."
            : "Put the phone or laptop in front of you, a little below your face. The server checks the pictures and throws them away."
        }
      >
        {status === "running" && (
          <Button variant="danger" onClick={monitor.stop}>
            <Square className="size-4" fill="currentColor" /> Stop
          </Button>
        )}
      </PageHeader>
      <FormError>{monitor.error}</FormError>
      <div className="mt-4 grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 rounded-card bg-[#0b1118] p-3">
          <div
            className={cx(
              "relative mx-auto w-fit",
              !busy && "hidden",
              mirror && "-scale-x-100",
            )}
          >
            <video
              ref={monitor.video}
              muted
              playsInline
              className="block max-h-[68vh] max-w-full rounded"
            />
            {result && (
              <Outlines outlines={result.outlines} closed={result.closed} />
            )}
          </div>
          {!busy && (
            <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-[#e6eef4]">
              <Button
                className="h-13 px-7 text-lg"
                onClick={() => start({ kind: "camera" })}
              >
                <Camera className="size-5" /> Use my camera
              </Button>
              {!isGuest && (
                <div className="w-full max-w-72 rounded-card bg-surface p-4 text-ink">
                  <Select
                    label="Where are the pictures checked?"
                    value={place}
                    onChange={(event) => setPlace(event.target.value as Place)}
                    options={[
                      {
                        value: "device",
                        label: "On this device, also offline",
                      },
                      { value: "server", label: "On the server (old phones)" },
                    ]}
                  />
                </div>
              )}
              <p className="text-sm">No camera here? Try a video:</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => start({ kind: "video", url: "/demo.webm" })}
                >
                  <Play className="size-4" /> Demo video
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => file.current?.click()}
                >
                  <Film className="size-4" /> Video file
                </Button>
              </div>
              <input
                ref={file}
                type="file"
                accept="video/*"
                aria-label="Video file"
                className="hidden"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  if (chosen)
                    start({ kind: "video", url: URL.createObjectURL(chosen) });
                  event.target.value = "";
                }}
              />
            </div>
          )}
        </div>
        <div className="space-y-5">
          {monitor.offline && (
            <p
              role="alert"
              className="rounded-card bg-danger px-5 py-4 text-lg font-bold text-white"
            >
              No connection. The alarm does not work now.
            </p>
          )}
          {result && !last ? (
            <>
              <LevelPanel level={result.level} reason={result.reason} />
              {result.needs_break && (
                <p
                  role="status"
                  className="rounded-card bg-warning-soft px-5 py-4 font-bold text-warning-ink"
                >
                  You have been driving for two hours. Take a break.
                </p>
              )}
              <Card>
                <div className="space-y-4">
                  <Meter
                    label="Eyes open"
                    value={result.open_ear ? result.ear / result.open_ear : 0}
                    limit={0.6}
                    bad={result.closed}
                    text={
                      result.open_ear
                        ? percent(Math.min(result.ear / result.open_ear, 1))
                        : "..."
                    }
                  />
                  <Meter
                    label="Eyes closed in the last minute"
                    value={result.perclos}
                    limit={PERCLOS_LIMIT}
                    bad={result.perclos >= PERCLOS_LIMIT}
                    text={percent(result.perclos)}
                  />
                </div>
                <dl className="mt-5 grid grid-cols-3 gap-y-4 border-t border-line pt-4">
                  {[
                    ["Time", clock(result.seconds)],
                    ["Alarms", result.alarms],
                    ["Yawns", result.yawns],
                    ["Blinks", result.blinks],
                    ["Head", `${Math.round(result.pitch)}°`],
                    [
                      place === "device" ? "Checked in" : "Answer in",
                      `${Math.round(monitor.delay)} ms`,
                    ],
                  ].map(([name, value]) => (
                    <div key={name}>
                      <dt className="text-sm text-muted">{name}</dt>
                      <dd className="text-xl font-bold tabular-nums">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </>
          ) : status === "starting" ? (
            <Card>
              <p role="status">
                Loading the networks. The first time this needs about 9 MB,
                later nothing.
              </p>
            </Card>
          ) : last ? (
            <>
              {!isGuest && (
                <p className="rounded-card bg-warning-soft px-5 py-4 text-warning-ink">
                  No connection. This drive waits on your device and is sent
                  when you are online again.
                </p>
              )}
              <Summary drive={last} />
              {isGuest && (
                <Link to="/register" className={buttonClass()}>
                  Create an account to save drives
                </Link>
              )}
            </>
          ) : (
            <Card title="When does it warn you?">
              <ul className="list-disc space-y-2 pl-5">
                <li>Eyes closed for 1.5 seconds: loud alarm.</li>
                <li>Head down for 2 seconds: loud alarm.</li>
                <li>Head turned away for 2.5 seconds: loud alarm.</li>
                <li>
                  Eyes closed for 15% of the last minute, or three yawns in five
                  minutes: take a break.
                </li>
              </ul>
              <p className="mt-4 text-sm text-muted">
                Turn the sound on and keep this page open. This is a student
                project and not a safety system. Never drive when you are tired.
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
