import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onNewDay, todayByClock } from "../src/shell/today";

const stops: (() => void)[] = [];

function listen(heard: string[], name: string): () => void {
  const stop = onNewDay(() => heard.push(`${name} ${todayByClock()}`));
  stops.push(stop);
  return stop;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 23, 58, 30) });
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});

describe("onNewDay", () => {
  it("moves today on and tells every listener once, within a minute of midnight", () => {
    const heard: string[] = [];
    listen(heard, "lists");
    listen(heard, "notebook");
    heard.length = 0;
    expect(todayByClock()).toBe("2026-12-08");

    vi.advanceTimersByTime(60_000);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(heard).toEqual(["lists 2026-12-09", "notebook 2026-12-09"]);
    expect(todayByClock()).toBe("2026-12-09");

    vi.advanceTimersByTime(10 * 60_000);
    expect(heard).toHaveLength(2);
  });

  it("stops telling a listener once it stops listening", () => {
    const heard: string[] = [];
    const stopLists = listen(heard, "lists");
    listen(heard, "notebook");
    heard.length = 0;

    stopLists();
    vi.advanceTimersByTime(2 * 60_000);
    expect(heard).toEqual(["notebook 2026-12-09"]);
  });

  it("gives today by the clock once a listener starts, after days when nothing listened", () => {
    listen([], "lists")();
    vi.setSystemTime(new Date(2026, 11, 10, 7, 0));

    listen([], "calendar");
    expect(todayByClock()).toBe("2026-12-10");
  });
});
