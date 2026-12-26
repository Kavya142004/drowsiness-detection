import { describe, expect, it } from "vitest";
import rules from "../../../backend/tests/monitor_cases.json";
import { Monitor, type Frame } from "../lib/monitor";

// backend/tests/test_monitor.py plays the same file, so the browser and the server always decide the same.
describe("the rules", () => {
  it.each(rules.cases.map((c) => [c.name, c] as const))("%s", (_, test) => {
    const monitor = new Monitor();
    let time = 0;
    let result = {};
    for (const [seconds, values] of test.steps as [number, Partial<Frame>][])
      for (
        let i = 0;
        i < Math.round(seconds * rules.pictures_per_second);
        i++
      ) {
        result = monitor.add({
          ...rules.normal,
          ...values,
          time: Number(time.toFixed(3)),
        });
        time += 1 / rules.pictures_per_second;
      }
    const { perclos, ...expected } = test.expected as Record<string, unknown>;
    const events = monitor.events.map((e) => e.kind);
    expect({ ...result, events }).toMatchObject(expected);
    if (perclos !== undefined)
      expect((result as { perclos: number }).perclos).toBeCloseTo(
        perclos as number,
        1,
      );
  });

  it("asks for a break after two hours", () => {
    const monitor = new Monitor();
    let result;
    for (let time = 0; time < 7202; time++)
      result = monitor.add({ ...rules.normal, time });
    expect(result).toMatchObject({ needs_break: true, level: "awake" });
  });
});
