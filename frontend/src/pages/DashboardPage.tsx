import { useQuery } from "@tanstack/react-query";
import { CarFront } from "lucide-react";
import { Link } from "react-router-dom";
import { HourChart } from "../components/HourChart";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  PageHeader,
  QueryState,
  Stat,
} from "../components/ui";
import { api, type Page } from "../lib/api";
import { useUser } from "../lib/auth";
import { clock, sources, type Drive } from "../lib/drive";
import { formatDateTime } from "../lib/format";

type Dashboard = {
  drives: number;
  seconds: number;
  alarms: number;
  yawns: number;
  hours: { hour: number; seconds: number; alarms: number }[];
};

export function DashboardPage() {
  const user = useUser();
  const offset = -new Date().getTimezoneOffset();
  const totals = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<Dashboard>(`/dashboard?offset=${offset}`),
  });
  const drives = useQuery({
    queryKey: ["drives", "latest"],
    queryFn: () => api.get<Page<Drive>>("/drives?page_size=5"),
  });
  return (
    <>
      <PageHeader
        title={`Hello, ${user.full_name.split(" ")[0]}`}
        subtitle="Your last 30 days."
      >
        <Link to="/app/live" className={buttonClass()}>
          <CarFront className="size-5" /> Start a drive
        </Link>
      </PageHeader>
      <QueryState query={totals}>
        {(t) => (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label="Drives" value={t.drives} />
              <Stat
                label="Hours on the road"
                value={(t.seconds / 3600).toFixed(1)}
              />
              <Stat label="Alarms" value={t.alarms} />
              <Stat label="Yawns" value={t.yawns} />
            </div>
            <Card title="Alarms by time of day" className="mt-5">
              {t.drives > 0 ? (
                <HourChart hours={t.hours} />
              ) : (
                <p className="text-muted">
                  You see this after your first drive.
                </p>
              )}
            </Card>
          </>
        )}
      </QueryState>
      <Card
        title="Latest drives"
        className="mt-5"
        action={
          <Link to="/app/drives" className="font-semibold text-accent-ink">
            All drives
          </Link>
        }
      >
        <QueryState query={drives}>
          {(page) =>
            page.items.length === 0 ? (
              <EmptyState title="No drives yet">
                Start one with your camera or the demo video.
              </EmptyState>
            ) : (
              <ul className="-my-2 divide-y divide-line">
                {page.items.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/app/drives/${d.id}`}
                      className="flex items-center gap-4 py-3"
                    >
                      <span className="font-semibold">
                        {formatDateTime(d.started_at)}
                      </span>
                      <span className="text-muted">
                        {clock(d.seconds)}
                        <span className="max-sm:hidden">
                          {" "}
                          · {sources[d.source]}
                        </span>
                      </span>
                      <span className="ml-auto">
                        <Badge tone={d.alarms ? "danger" : "success"}>
                          {d.alarms
                            ? `${d.alarms} ${d.alarms === 1 ? "alarm" : "alarms"}`
                            : "No alarm"}
                        </Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </Card>
    </>
  );
}
