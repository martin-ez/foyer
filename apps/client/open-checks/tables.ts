import type { Opened } from "./measure";

/** A row of the report's table, by the name of its columns. */
export type Row = Record<string, string | number | undefined>;

/** The table of an app's opens: a row for each open on each network, with the median of each
 *  number over the times it was made. With two versions, each number has a row instead, with both
 *  medians, and how much more the second's median and its lowest number are. */
export function tableOf(opened: Opened[], versions: string[]): Row[] {
  const [before, after] = versions;
  const kinds = [...Map.groupBy(opened, ({ network, open }) => `${network}\n${open}`).values()];
  if (before === undefined || after === undefined) return kinds.map(summary);
  return kinds.flatMap((opens) => comparison(opens, before, after));
}

function summary(opens: Opened[]): Row {
  const medians = numbersOf(opens).map((name) => [name, median(sorted(opens, name))]);
  return { ...openOf(opens), ...Object.fromEntries(medians), times: opens.length };
}

function comparison(opens: Opened[], before: string, after: string): Row[] {
  const of = (version: string) => opens.filter((open) => open.version === version);
  return numbersOf(opens).map((name) => {
    const [one, other] = [sorted(of(before), name), sorted(of(after), name)];
    return {
      ...openOf(opens),
      number: name,
      [before]: median(one),
      [after]: median(other),
      difference: median(other) - median(one),
      "difference of lowest": lowest(other) - lowest(one),
    };
  });
}

function openOf([first]: Opened[]): Row {
  return { network: first?.network, open: first?.open };
}

function numbersOf([first]: Opened[]): string[] {
  return Object.keys(first?.milestones ?? {});
}

function sorted(opens: Opened[], name: string): number[] {
  return opens.map((open) => open.milestones[name] ?? Number.NaN).sort((a, b) => a - b);
}

function median(numbers: number[]): number {
  return numbers[Math.floor(numbers.length / 2)] ?? Number.NaN;
}

function lowest(numbers: number[]): number {
  return numbers[0] ?? Number.NaN;
}
