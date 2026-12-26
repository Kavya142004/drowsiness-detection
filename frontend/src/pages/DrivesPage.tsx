import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  PageHeader,
} from "../components/ui";
import { api, query, type Page } from "../lib/api";
import { clock, percent, sources, type Drive } from "../lib/drive";
import { formatDateTime } from "../lib/format";

export function DrivesPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const drives = useQuery({
    queryKey: ["drives", page],
    queryFn: () => api.get<Page<Drive>>(`/drives${query({ page })}`),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader
        title="My drives"
        subtitle="Only numbers are saved, never pictures."
      >
        <Link to="/app/live" className={buttonClass()}>
          Start a drive
        </Link>
      </PageHeader>
      <Card>
        <DataTable
          query={drives}
          rowKey={(drive) => drive.id}
          onRowClick={(drive) => navigate(`/app/drives/${drive.id}`)}
          onPage={setPage}
          empty={
            <EmptyState title="No drives yet">
              Start one with your camera or the demo video.
            </EmptyState>
          }
          columns={[
            {
              header: "Start",
              cell: (d) => (
                <Link to={`/app/drives/${d.id}`} className="font-semibold">
                  {formatDateTime(d.started_at)}
                </Link>
              ),
            },
            { header: "From", cell: (d) => sources[d.source] },
            { header: "Time", align: "right", cell: (d) => clock(d.seconds) },
            { header: "Yawns", align: "right", cell: (d) => d.yawns },
            {
              header: "Eyes closed at most",
              align: "right",
              cell: (d) => percent(d.highest_perclos),
            },
            {
              header: "Alarms",
              align: "right",
              cell: (d) => (
                <Badge tone={d.alarms ? "danger" : "success"}>{d.alarms}</Badge>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
