import { describe, expect, it } from "vitest";
import { BreakdownSteps } from "../src/budget/breakdown-steps";

function watched() {
  const steps = new BreakdownSteps();
  const told: unknown[] = [];
  const stop = steps.subscribe(() => told.push(steps.get()));
  return { steps, told, stop };
}

describe("BreakdownSteps", () => {
  it("starts at the month", () => {
    expect(new BreakdownSteps().get()).toBeNull();
  });

  it("opens a step and tells who's listening", () => {
    const { steps, told } = watched();
    steps.open({ kind: "expense", headings: ["housing"] });
    expect(steps.get()).toEqual({ kind: "expense", headings: ["housing"] });
    steps.open(null);
    expect(steps.get()).toBeNull();
    expect(told).toEqual([{ kind: "expense", headings: ["housing"] }, null]);
  });

  it("opens a kind from wherever it is", () => {
    const { steps } = watched();
    steps.open({ kind: "expense", headings: ["housing"] });
    steps.openKind("expense");
    expect(steps.get()).toEqual({ kind: "expense", headings: [] });
    steps.openKind("debt");
    expect(steps.get()).toEqual({ kind: "debt", headings: [] });
  });

  it("tells no one when the kind asked for is open already", () => {
    const { steps, told } = watched();
    steps.openKind("debt");
    steps.openKind("debt");
    expect(told).toHaveLength(1);
  });

  it("stops telling a listener once it's stopped", () => {
    const { steps, told, stop } = watched();
    stop();
    steps.openKind("budget");
    expect(told).toEqual([]);
  });
});
