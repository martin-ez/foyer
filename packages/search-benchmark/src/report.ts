import { kinds, type Outcome, scoreOf, wentWell } from "./score";

/** Writes how the searches went, for people to read and to compare with the last time: the score, a
 *  line for each kind, then every search that didn't go well. */
export function reportOf(outcomes: readonly Outcome[]): string {
  const rows = kinds.map((kind) => rowOf(kind, outcomes, (each) => each.kind === kind));
  const missed = outcomes.filter((outcome) => !wentWell(outcome)).map(lineOf);
  return [
    `Score: ${scoreOf(outcomes).toFixed(1)} of 100`,
    "",
    "| Searches | Went well | Wanted thing first | Strays in the first five |",
    "| --- | --- | --- | --- |",
    ...rows,
    rowOf("**all**", outcomes, () => true),
    "",
    ...(missed.length > 0 ? ["What didn’t go well:", "", ...missed, ""] : []),
  ].join("\n");
}

function rowOf(
  name: string,
  outcomes: readonly Outcome[],
  isCounted: (outcome: Outcome) => boolean,
): string {
  const counted = outcomes.filter(isCounted);
  const wanting = counted.filter(({ search }) => search.wanted.length > 0);
  const well = counted.filter(wentWell).length;
  const first = wanting.filter(({ place }) => place === 1).length;
  const strays = counted.reduce((sum, { stray }) => sum + stray, 0) / Math.max(counted.length, 1);
  const firsts = wanting.length > 0 ? `${first} of ${wanting.length}` : "";
  return `| ${name} | ${well} of ${counted.length} | ${firsts} | ${strays.toFixed(1)} |`;
}

function lineOf({ search, kind, place, shown, stray }: Outcome): string {
  const how = () => {
    if (search.wanted.length === 0) return `${stray} of the first five stray`;
    if (shown === 0) return "nothing shown";
    return place === null ? `not among the ${shown} shown` : `at place ${place}`;
  };
  return `- “${search.typed}” (${search.id}, ${kind}): ${how()}`;
}
