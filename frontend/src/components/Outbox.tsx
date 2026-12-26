import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useUser } from "../lib/auth";
import { isOver, sendDrives, waitingDrives } from "../lib/outbox";

const TRY_AGAIN = 20_000;

/** Sends drives that were finished without a connection, and says how many still wait. */
export function Outbox() {
  const { id } = useUser();
  const queries = useQueryClient();
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let left = false; // this page was closed
    async function send() {
      if ((await waitingDrives(id)).length > 0) {
        const sent = await sendDrives(id);
        if (sent.length > 0 && !left) void queries.invalidateQueries();
      }
      const waits = (await waitingDrives(id)).filter(isOver);
      if (!left) setWaiting(waits.length);
    }
    const tryNow = () => void send().catch(() => undefined); // for example a private window without storage
    tryNow();
    const timer = setInterval(tryNow, TRY_AGAIN);
    window.addEventListener("online", tryNow);
    return () => {
      left = true;
      clearInterval(timer);
      window.removeEventListener("online", tryNow);
    };
  }, [id, queries]);

  if (waiting === 0) return null;
  return (
    <p role="status" className="bg-warning-soft px-5 py-3 text-warning-ink">
      {waiting === 1 ? "1 drive waits" : `${waiting} drives wait`} on this
      device for a connection.
    </p>
  );
}
