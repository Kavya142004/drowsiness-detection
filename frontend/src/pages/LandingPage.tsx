import { Link } from "react-router-dom";
import { Brand } from "../components/Brand";
import { DemoPlayer } from "../components/DemoPlayer";
import { buttonClass, cx } from "../components/ui";
import { useAuth } from "../lib/auth";

const signs = [
  {
    limit: "1.5 s",
    title: "Eyes closed",
    text: "At 60 km/h the car moves 25 metres in this time. The alarm rings until your eyes are open.",
  },
  {
    limit: "2 s",
    title: "Head down",
    text: "The app knows how you normally hold your head and compares the angle.",
  },
  {
    limit: "2.5 s",
    title: "Looking away",
    text: "A look into the mirror is shorter. A look at the phone is not.",
  },
  {
    limit: "15%",
    title: "Slow eyelids",
    text: "If your eyes are closed for 15% of the last minute, it is time for a break.",
  },
  {
    limit: "3",
    title: "Yawns",
    text: "Three yawns in five minutes are an early sign.",
  },
];

export function LandingPage() {
  const { user } = useAuth();
  return (
    <div className="min-h-dvh bg-surface">
      <div className="bg-[#0b1118] text-[#e6eef4]">
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5">
          <Brand />
          <nav className="flex items-center gap-2">
            {user ? (
              <Link to="/app" className={buttonClass()}>
                Open dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-control px-4 py-2 font-semibold hover:bg-[#1f3140]"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className={cx(buttonClass(), "max-sm:hidden")}
                >
                  Create account
                </Link>
              </>
            )}
          </nav>
        </header>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-6 lg:grid-cols-[1.1fr_1fr] lg:pb-20">
          <div>
            <h1 className="text-5xl font-extrabold leading-[1.03] sm:text-6xl">
              It sees that you fall asleep before you do.
            </h1>
            <p className="mt-6 max-w-lg text-xl">
              A camera watches your eyes, your mouth and your head while you
              drive and wakes you up in time.
            </p>
            <Link
              to={user ? "/app/live" : "/drive"}
              className={cx(buttonClass(), "mt-8 h-13 px-7 text-lg")}
            >
              Start a drive
            </Link>
            <p className="mt-4 max-w-md opacity-80">
              Works without an account and without a connection. The pictures
              never leave your phone.
            </p>
          </div>
          <DemoPlayer />
        </section>
      </div>
      <main className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-4xl font-bold">Five signs, clear limits</h2>
        <dl className="mt-8 divide-y divide-line border-y border-line">
          {signs.map((sign) => (
            <div
              key={sign.title}
              className="grid items-baseline gap-x-8 gap-y-1 py-5 sm:grid-cols-[7rem_13rem_1fr]"
            >
              <dd className="text-4xl font-extrabold text-accent-ink">
                {sign.limit}
              </dd>
              <dt className="text-2xl font-bold">{sign.title}</dt>
              <dd className="text-lg text-muted">{sign.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-10 max-w-3xl text-muted">
          The person in the video is computer-generated, the results are real.
          This is a student project and not a safety system. When you are tired,
          stop and sleep.
        </p>
      </main>
    </div>
  );
}
