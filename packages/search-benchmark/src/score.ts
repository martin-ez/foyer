import type { Benchmark, Item, Search } from "./household";

/** Gives the ids of the items a search shows for what was typed, the best first. A picture shows as
 *  the item it's on. */
export type Answer = (typed: string) => readonly string[];

/** What makes a search easy or hard: whether what's wanted says every word typed, in any order,
 *  says it in other words or is a picture, or whether the household has only something near it, or
 *  nothing. */
export type Kind = (typeof kinds)[number];

/** Every kind of search, from what a search by words finds to what it should stay silent for. */
export const kinds = [
  "same words",
  "other words",
  "picture",
  "only something near",
  "nothing",
] as const;

/** How one search went. `place` is where the first wanted thing came, from 1, or null, and `stray`
 *  how many of the first five were neither wanted nor worth showing. */
export type Outcome = {
  search: Search;
  kind: Kind;
  place: number | null;
  shown: number;
  stray: number;
};

const shownFirst = 5;
const findingCounts = 5;

/** Asks a way of searching everything in one half of the benchmark. */
export function outcomesOf(benchmark: Benchmark, half: Search["half"], answer: Answer): Outcome[] {
  const itemOf = new Map(benchmark.pictures.map(({ id, on }) => [id, on]));
  const itemsOf = (ids: readonly string[]) => new Set(ids.map((id) => itemOf.get(id) ?? id));
  return benchmark.searches
    .filter((search) => search.half === half)
    .map((search) => {
      const results = [...new Set(answer(search.typed))];
      const wanted = itemsOf(search.wanted);
      const worthShowing = itemsOf([...search.wanted, ...search.related]);
      const at = results.findIndex((id) => wanted.has(id));
      return {
        search,
        kind: kindOf(benchmark, search),
        place: at < 0 ? null : at + 1,
        shown: results.length,
        stray: results.slice(0, shownFirst).filter((id) => !worthShowing.has(id)).length,
      };
    });
}

/** Whether a search went well: something wanted was in the first five or, when there's nothing to
 *  want, nothing stray was. */
export function wentWell({ search, place, stray }: Outcome): boolean {
  if (search.wanted.length === 0) return stray === 0;
  return place !== null && place <= shownFirst;
}

/** How good a search is, out of 100. Finding what's wanted counts five times as much as showing
 *  nothing stray when there's nothing to find. */
export function scoreOf(outcomes: readonly Outcome[]): number {
  const shareOf = (isCounted: (outcome: Outcome) => boolean) => {
    const counted = outcomes.filter(isCounted);
    return counted.filter(wentWell).length / Math.max(counted.length, 1);
  };
  const found = shareOf(({ search }) => search.wanted.length > 0);
  const quiet = shareOf(({ search }) => search.wanted.length === 0);
  return (100 * (findingCounts * found + quiet)) / (findingCounts + 1);
}

function kindOf({ items, pictures }: Benchmark, { typed, wanted, related }: Search): Kind {
  if (wanted.length === 0) return related.length > 0 ? "only something near" : "nothing";
  const asked = fold(typed).split(" ");
  const says = ({ title, lines = [] }: Item) => {
    const said = fold([title, ...lines].join(" "));
    return asked.every((word) => said.includes(word));
  };
  if (items.some((item) => wanted.includes(item.id) && says(item))) return "same words";
  return pictures.some(({ id }) => wanted.includes(id)) ? "picture" : "other words";
}

function fold(words: string): string {
  return words.trim().replace(/\s+/g, " ").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}
