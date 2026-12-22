import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaintQueue } from "../../src/documents/design/paint-queue";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function queueOf(steps: number) {
  const shown: string[] = [];
  const queue = new PaintQueue<{ name: string }, string, string>(
    {
      *begin(wanted) {
        for (let step = 0; step < steps; step++) yield;
        return wanted;
      },
      show: ({ name }, picture) => shown.push(`${name} ${picture}`),
    },
    0,
  );
  return { queue, shown };
}

const band = { name: "band" };
const bar = { name: "bar" };

describe("PaintQueue", () => {
  it("leaves the page time between the steps of a picture", () => {
    const { queue, shown } = queueOf(2);
    queue.ask(band, "pale");
    expect(shown).toEqual([]);
    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();
    expect(shown).toEqual([]);
    vi.advanceTimersToNextTimer();
    expect(shown).toEqual(["band pale"]);
  });

  it("shows the picture it's on, then the last one asked for, and none in between", () => {
    const { queue, shown } = queueOf(2);
    queue.ask(band, "pale");
    vi.advanceTimersToNextTimer();
    for (const wanted of ["paler", "richer", "rich"]) queue.ask(band, wanted);
    vi.runAllTimers();
    expect(shown).toEqual(["band pale", "band rich"]);
  });

  it("paints every canvas, however often one of them asks", () => {
    const { queue, shown } = queueOf(1);
    queue.ask(band, "pale");
    queue.ask(bar, "pale");
    queue.ask(band, "rich");
    vi.runAllTimers();
    expect(shown).toEqual(["bar pale", "band rich"]);
  });

  it("goes on when it's asked again after it was done", () => {
    const { queue, shown } = queueOf(1);
    queue.ask(band, "pale");
    vi.runAllTimers();
    queue.ask(band, "rich");
    vi.runAllTimers();
    expect(shown).toEqual(["band pale", "band rich"]);
  });

  it("never paints a canvas that's gone, even one it was on", () => {
    const { queue, shown } = queueOf(2);
    queue.ask(band, "pale");
    queue.ask(bar, "pale");
    vi.advanceTimersToNextTimer();
    queue.forget(band);
    queue.forget(bar);
    vi.runAllTimers();
    expect(shown).toEqual([]);
  });
});
