import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving } from "../src/design/stillness";
import { Connection } from "../src/frame/connection";
import type { Found } from "../src/frame/library";
import { asksAfter, TypedSearch, waitsAtMost } from "../src/frame/typed-search";

const byWords = [{ id: "wrap" }];
const both = [{ id: "wrap" }, { id: "gift" }];
const withArrived = [{ id: "wrap" }, { id: "ribbon" }];

type Asked = {
  typed: string;
  signal: AbortSignal;
  answer: (found: Found[]) => void;
  fail: () => void;
};

let asked: Asked[];
let household: Found[];
let connection: Connection;
let search: TypedSearch;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  household = byWords;
  connection = new Connection(() => {});
  search = new TypedSearch({ connection, search: finds }, "");
  stop = search.follow();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

function finds(typed: string) {
  if (typed.length < 2) return null;
  const withMeaning = async (signal: AbortSignal) => {
    const found = await new Promise<Found[]>((answer, fail) =>
      asked.push({ typed, signal, answer, fail }),
    );
    const byMeaning = found.filter(({ id }) => household.every((each) => each.id !== id));
    return () => [...household, ...byMeaning];
  };
  return { byWords: () => household, withMeaning };
}

const loseConnection = () => connection.take("lost", { count: 0, since: null });
const comeBack = () => connection.take("open", { count: 0, since: null });
const pass = (milliseconds: number) => vi.advanceTimersByTimeAsync(milliseconds);

async function answer(found: Found[]) {
  asked.at(-1)?.answer(found);
  await pass(0);
}

describe("a search as someone types", () => {
  it("shows nothing found until there's enough to look for", () => {
    search.type("p");

    expect(search.results.get()).toBeNull();
  });

  it("shows what the words find at once, and what's found by meaning once it's there", async () => {
    search.type("presents");
    expect(search.results.get()).toEqual({ found: byWords, settled: false });

    await pass(asksAfter);
    await answer(both);
    expect(search.results.get()).toEqual({ found: both, settled: true });
  });

  it("asks only once someone stops typing, for the last words", async () => {
    for (const typed of ["pre", "prese", "presents"]) {
      search.type(typed);
      await pass(asksAfter - 1);
    }
    expect(asked).toEqual([]);

    await pass(1);
    expect(asked.map(({ typed }) => typed)).toEqual(["presents"]);
  });

  it("drops the answer to what was typed before", async () => {
    search.type("presents");
    await pass(asksAfter);
    search.type("presents for");
    expect(asked[0]?.signal.aborted).toBe(true);

    await answer(both);
    expect(search.results.get()).toEqual({ found: byWords, settled: false });
  });

  it("settles on the words when the answer takes too long, and drops it then", async () => {
    search.type("presents");
    await pass(waitsAtMost - 1);
    expect(search.results.get()?.settled).toBe(false);
    await pass(1);
    expect(search.results.get()).toEqual({ found: byWords, settled: true });

    await answer(both);
    expect(search.results.get()?.found).toEqual(byWords);
  });

  it("settles on the words at once when the household can't answer", async () => {
    search.type("presents");
    await pass(asksAfter);
    asked[0]?.fail();
    await pass(0);

    expect(search.results.get()).toEqual({ found: byWords, settled: true });
  });

  it("settles on what's there by then, with what's found by meaning", async () => {
    search.type("presents");
    await pass(asksAfter);
    const stopMoving = holdMoving();
    await answer(both);
    household = withArrived;
    stopMoving();
    await pass(0);

    expect(search.results.get()).toEqual({
      found: [...withArrived, { id: "gift" }],
      settled: true,
    });
  });

  it("settles on what's there by then when the household can't answer", async () => {
    search.type("presents");
    household = withArrived;
    await pass(waitsAtMost);

    expect(search.results.get()).toEqual({ found: withArrived, settled: true });
  });

  it("asks nothing once it's closed", async () => {
    search.type("presents");
    stop();
    await pass(waitsAtMost);

    expect(asked).toEqual([]);
    expect(search.results.get()?.settled).toBe(false);
  });
});

describe("a list someone is using", () => {
  it("doesn't change while a finger is on it", async () => {
    search.type("presents");
    await pass(asksAfter);
    const lift = holdMoving();
    await answer(both);
    await pass(waitsAtMost);
    expect(search.results.get()).toEqual({ found: byWords, settled: false });

    lift();
    await pass(0);
    expect(search.results.get()).toEqual({ found: both, settled: true });
  });

  it("stays as it is once they picked something on it", async () => {
    search.type("presents");
    await pass(asksAfter);
    search.keep();
    expect(search.results.get()).toEqual({ found: byWords, settled: true });

    await answer(both);
    expect(search.results.get()?.found).toEqual(byWords);
  });
});

describe("without a connection", () => {
  it("settles on the words at once, and asks nothing", async () => {
    loseConnection();
    search.type("presents");
    expect(search.results.get()).toEqual({ found: byWords, settled: true });

    await pass(waitsAtMost);
    expect(asked).toEqual([]);
  });

  it("searches again once it's back", async () => {
    loseConnection();
    search.type("presents");
    comeBack();
    await pass(asksAfter);
    await answer(both);

    expect(search.results.get()).toEqual({ found: both, settled: true });
  });

  it("searches again when it was lost before the answer came", async () => {
    search.type("presents");
    await pass(asksAfter);
    loseConnection();
    asked[0]?.fail();
    await pass(0);
    comeBack();
    await pass(asksAfter);

    expect(asked).toHaveLength(2);
  });

  it("leaves the list alone when someone picked something on it, or it has everything", async () => {
    loseConnection();
    search.type("presents");
    search.keep();
    comeBack();
    await pass(waitsAtMost);
    expect(asked).toEqual([]);

    search.type("presents");
    await pass(asksAfter);
    await answer(both);
    loseConnection();
    comeBack();
    await pass(waitsAtMost);
    expect(asked).toHaveLength(1);
  });
});
