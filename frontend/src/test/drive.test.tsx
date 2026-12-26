import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EventList, LevelPanel, Meter, Outlines } from "../components/drive";
import { HourChart } from "../components/HourChart";
import { clock } from "../lib/drive";

describe("drive", () => {
  it("writes the time like a clock", () => {
    expect(clock(5.9)).toBe("0:05");
    expect(clock(75)).toBe("1:15");
    expect(clock(3700)).toBe("1:01:40");
  });

  it("shows an alarm as an alert", () => {
    render(<LevelPanel level="alarm" reason="looking_away" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Look at the road!");
  });

  it("draws only closed eyes in red", () => {
    const shape: [number, number][] = [
      [0.1, 0.2],
      [0.3, 0.2],
      [0.2, 0.3],
    ];
    const { container } = render(
      <Outlines outlines={[shape, shape, shape]} closed />,
    );
    const colors = [...container.querySelectorAll("polygon")].map((p) =>
      p.getAttribute("stroke"),
    );
    expect(colors).toEqual(["#ff5a52", "#ff5a52", "#5fe3f7"]);
    expect(container.querySelector("polygon")).toHaveAttribute(
      "points",
      "0.1,0.2 0.3,0.2 0.2,0.3",
    );
  });

  it("keeps the meter inside its frame", () => {
    render(
      <Meter
        label="Eyes open"
        value={1.4}
        limit={0.6}
        bad={false}
        text="100%"
      />,
    );
    expect(screen.getByRole("meter").firstChild).toHaveStyle({ width: "100%" });
  });

  it("lists events with time and length", () => {
    render(
      <EventList items={[{ kind: "eyes_closed", start: 61, seconds: 2.84 }]} />,
    );
    expect(screen.getByText("1:01")).toBeVisible();
    expect(screen.getByText("Eyes closed")).toBeVisible();
    expect(screen.getByText("2.8 s")).toBeVisible();
  });

  it("names the hour with the most alarms", () => {
    render(
      <HourChart
        hours={[
          { hour: 9, seconds: 600, alarms: 1 },
          { hour: 23, seconds: 600, alarms: 4 },
        ]}
      />,
    );
    expect(screen.getByText(/between 23:00 and 0:00/)).toBeVisible();
    expect(screen.getByText("14:00, no drive")).toBeInTheDocument();
  });
});
