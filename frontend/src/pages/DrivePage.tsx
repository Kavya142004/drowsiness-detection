import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LineChart } from "../components/charts";
import { EventList } from "../components/drive";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Card,
  Modal,
  PageHeader,
  QueryState,
  Stat,
} from "../components/ui";
import { api } from "../lib/api";
import { clock, PERCLOS_LIMIT, percent, type DriveDetail } from "../lib/drive";
import { formatDateTime } from "../lib/format";

export function DrivePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const drive = useQuery({
    queryKey: ["drive", id],
    queryFn: () => api.get<DriveDetail>(`/drives/${id}`),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/drives/${id}`),
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ["drives"] });
      void queries.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Drive deleted.");
      navigate("/app/drives");
    },
    onError: toast.error,
  });
  return (
    <QueryState query={drive}>
      {(d) => (
        <>
          <PageHeader
            title={`Drive on ${formatDateTime(d.started_at)}`}
            subtitle={
              d.source === "example"
                ? "Example with random measurements, checked by the real rules."
                : `${d.frames} pictures checked${d.milliseconds ? `, about ${Math.round(d.milliseconds)} ms each` : ""}.`
            }
          >
            {d.source === "example" && <Badge>Example</Badge>}
            <Button variant="secondary" onClick={() => setAsking(true)}>
              <Trash2 className="size-4" /> Delete
            </Button>
          </PageHeader>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Time" value={clock(d.seconds)} />
            <Stat label="Alarms" value={d.alarms} />
            <Stat label="Yawns" value={d.yawns} />
            <Stat
              label="Blinks"
              value={d.blinks}
              note={
                d.seconds > 60 &&
                `${Math.round(d.blinks / (d.seconds / 60))} per minute`
              }
            />
          </div>
          <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
            <Card title="Eyes closed in the last minute" className="min-w-0">
              {d.points.length > 1 ? (
                <>
                  <LineChart
                    labels={d.points.map((p) => clock(p.time))}
                    series={[
                      {
                        name: "Eyes closed",
                        color: "var(--series-1)",
                        values: d.points.map((p) => p.perclos * 100),
                      },
                      {
                        name: "Limit",
                        color: "var(--danger)",
                        values: d.points.map(() => PERCLOS_LIMIT * 100),
                      },
                    ]}
                    format={(value) => `${Math.round(value)}%`}
                    summary={`Highest value ${percent(d.highest_perclos)}, limit ${percent(PERCLOS_LIMIT)}`}
                  />
                  <p className="mt-3 text-sm text-muted">
                    Doctors call this PERCLOS. The value starts after 20
                    seconds.
                  </p>
                </>
              ) : (
                <p className="text-muted">
                  The drive was too short for a chart.
                </p>
              )}
            </Card>
            <Card title="What happened">
              <EventList items={d.events} />
            </Card>
          </div>
          {asking && (
            <Modal title="Delete this drive?" onClose={() => setAsking(false)}>
              <p>The numbers of this drive are deleted for good.</p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setAsking(false)}>
                  Keep it
                </Button>
                <Button
                  variant="danger"
                  loading={remove.isPending}
                  onClick={() => remove.mutate()}
                >
                  Delete drive
                </Button>
              </div>
            </Modal>
          )}
        </>
      )}
    </QueryState>
  );
}
