import { existsSync, readFileSync } from "node:fs";
import { cpuSlowdown, type Opened, opensFile } from "./measure";

/** Prints a table for each app the open checks opened, with every open on each network: the
 *  median of each number over the times it was made. */
export default function report() {
  if (!existsSync(opensFile)) return;
  const opened = readFileSync(opensFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Opened);
  for (const app of new Set(opened.map((open) => open.app))) {
    const kinds = new Map<string, Opened[]>();
    for (const open of opened.filter((each) => each.app === app)) {
      const key = `${open.network}\n${open.open}`;
      kinds.set(key, [...(kinds.get(key) ?? []), open]);
    }
    console.log(
      `Opening ${app} in a phone's viewport, with its main thread ${cpuSlowdown}× slower, in milliseconds:`,
    );
    console.table([...kinds.values()].map(summary));
  }
}

function summary(opens: Opened[]) {
  const [first] = opens;
  const median = (name: string) => {
    const sorted = opens.map((open) => open.milestones[name] ?? Number.NaN).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const names = Object.keys(first?.milestones ?? {});
  return {
    network: first?.network,
    open: first?.open,
    ...Object.fromEntries(names.map((name) => [name, median(name)])),
    times: opens.length,
  };
}
