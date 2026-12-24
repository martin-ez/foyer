import { describe, expect, it } from "vitest";
import {
  type Benchmark,
  benchmark,
  outcomesOf,
  reportOf,
  type Search,
  scoreOf,
  wentWell,
} from "../src";

const items = ["Boiler service", "Lisbon", "Cafetería", "Gutters", "Bins", "Tent"].map((title) => ({
  id: title.toLowerCase(),
  space: "Home",
  title,
}));
const pictures = [
  { id: "tram", on: "lisbon", file: "tram.jpg", kind: "photo" as const, shows: "A yellow tram." },
];

const search = (typed: string, wanted: string[], more: Partial<Search> = {}): Search => ({
  ...{ id: typed, typed, moments: [], half: "choosing" },
  ...{ wanted, related: [], ...more },
});

function outcomeOf(asked: Search, results: string[]) {
  const made: Benchmark = { items, pictures, searches: [asked] };
  const [outcome] = outcomesOf(made, "choosing", () => results);
  if (!outcome) throw new Error("The search wasn't asked.");
  return outcome;
}

describe("how a search went", () => {
  it("goes well when something wanted is in the first five", () => {
    const fifth = outcomeOf(search("heating", ["bins"]), ["a", "b", "c", "d", "bins"]);
    const sixth = outcomeOf(search("heating", ["bins"]), ["a", "b", "c", "d", "e", "bins"]);

    expect([fifth.place, wentWell(fifth)]).toEqual([5, true]);
    expect([sixth.place, wentWell(sixth)]).toEqual([6, false]);
  });

  it("takes the item a picture is on for the picture", () => {
    expect(outcomeOf(search("tram", ["tram"]), ["lisbon"]).place).toBe(1);
  });

  it("counts something shown twice once", () => {
    expect(outcomeOf(search("trash", ["bins"]), ["tent", "tent", "bins"]).place).toBe(2);
  });

  it("goes well for what isn't there only when nothing stray shows", () => {
    const nothing = search("dentist", [], { related: ["tent"] });

    expect(wentWell(outcomeOf(nothing, []))).toBe(true);
    expect(wentWell(outcomeOf(nothing, ["tent"]))).toBe(true);
    expect(wentWell(outcomeOf(nothing, ["tent", "bins"]))).toBe(false);
  });

  it("counts strays among the first five only", () => {
    const asked = search("rain", ["gutters"], { related: ["tent"] });

    expect(outcomeOf(asked, ["gutters", "tent", "x", "y", "z", "w"]).stray).toBe(3);
  });

  it("tells searches apart by what makes them hard", () => {
    expect(outcomeOf(search("CAFETERIA", ["cafetería"]), []).kind).toBe("same words");
    expect(outcomeOf(search("service boiler", ["boiler service"]), []).kind).toBe("same words");
    expect(outcomeOf(search("heating", ["boiler service"]), []).kind).toBe("other words");
    expect(outcomeOf(search("yellow", ["tram"]), []).kind).toBe("picture");
    const near = search("dentist", [], { related: ["bins"] });
    expect(outcomeOf(near, []).kind).toBe("only something near");
    expect(outcomeOf(search("dentist", []), []).kind).toBe("nothing");
  });

  it("asks only the half it's told to", () => {
    const searches = [search("one", []), search("two", [], { half: "reporting" })];
    const asked = outcomesOf({ items, pictures, searches }, "reporting", () => []);

    expect(asked.map((outcome) => outcome.search.typed)).toEqual(["two"]);
  });
});

describe("the score", () => {
  const found = outcomeOf(search("bins", ["bins"]), ["bins"]);
  const missed = outcomeOf(search("rain", ["gutters"]), ["tent"]);
  const quiet = outcomeOf(search("dentist", []), []);
  const loud = outcomeOf(search("vet", []), ["tent"]);

  it("is 100 when everything goes well, and 0 when nothing does", () => {
    expect(scoreOf([found, quiet])).toBe(100);
    expect(scoreOf([missed, loud])).toBe(0);
  });

  it("counts finding five times as much as staying quiet", () => {
    expect(scoreOf([found, loud])).toBeCloseTo(5 * scoreOf([missed, quiet]));
  });

  it("doesn't depend on how many searches want something", () => {
    expect(scoreOf([found, missed, quiet, quiet, loud, loud])).toBeCloseTo(50);
  });
});

describe("the report", () => {
  it("counts each kind and lists what didn't go well", () => {
    const report = reportOf([
      outcomeOf(search("bins", ["bins"]), ["bins"]),
      outcomeOf(search("rain", ["gutters"]), ["tent", "bins"]),
      outcomeOf(search("trash", ["bins"]), ["a", "b", "c", "d", "e", "bins"]),
      outcomeOf(search("dentist", []), ["tent"]),
    ]);

    expect(report).toContain("Score: 27.8 of 100");
    expect(report).toContain("| same words | 1 of 1 | 1 of 1 | 0.0 |");
    expect(report).toContain("| other words | 0 of 2 | 0 of 2 | 3.5 |");
    expect(report).toContain("| **all** | 1 of 4 | 1 of 3 | 2.0 |");
    expect(report).toContain("“rain” (rain, other words): not among the 2 shown");
    expect(report).toContain("“trash” (trash, other words): at place 6");
    expect(report).toContain("“dentist” (dentist, nothing): 1 of the first five stray");
    expect(report).not.toContain("“bins”");
  });
});

describe("the made-up household", () => {
  const { searches } = benchmark;
  const known = new Set([...benchmark.items, ...benchmark.pictures].map(({ id }) => id));

  it("has one of everything it names", () => {
    const named = [
      ...benchmark.items.flatMap((item) => (item.in ? [item.in] : [])),
      ...benchmark.pictures.map(({ on }) => on),
      ...searches.flatMap(({ wanted, related }) => [...wanted, ...related]),
    ];

    expect(named.filter((id) => !known.has(id))).toEqual([]);
    expect(known.size).toBe(benchmark.items.length + benchmark.pictures.length);
  });

  it("holds every picture", () => {
    const files = Object.keys(import.meta.glob("../data/pictures/*"));
    const named = benchmark.pictures.map(({ file }) => `../data/pictures/${file}`);

    expect(files.toSorted()).toEqual(named.toSorted());
  });

  it("asks everything once", () => {
    expect(new Set(searches.map(({ typed }) => typed.toLowerCase())).size).toBe(searches.length);
    expect(new Set(searches.map(({ id }) => id)).size).toBe(searches.length);
  });
});
