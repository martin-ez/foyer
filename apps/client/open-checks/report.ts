import { existsSync, readFileSync } from "node:fs";
import { cpuSlowdown, type Opened, opensFile } from "./open";

/** Prints a table of every open the open checks measured, on each network: the median of each
 *  number over the times it was made. */
export default function report() {
  if (!existsSync(opensFile)) return;
  const opened = readFileSync(opensFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Opened);
  const kinds = new Map<string, Opened[]>();
  for (const open of opened) {
    const key = `${open.network}\n${open.open}`;
    kinds.set(key, [...(kinds.get(key) ?? []), open]);
  }
  console.log(
    `In a phone's viewport, with its main thread ${cpuSlowdown}× slower, in milliseconds:`,
  );
  console.table([...kinds.values()].map(summary));
}

function summary(opens: Opened[]) {
  const median = (pick: (open: Opened) => number) => {
    const sorted = opens.map(pick).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const [first] = opens;
  return {
    network: first?.network,
    open: first?.open,
    "first paint": median((open) => open.firstPaint),
    "Capture shows": median((open) => open.capture),
    "can add a task": median((open) => open.canAdd),
    "CanvasKit loaded": median((open) => open.canvasKit),
    "downloaded KB": median((open) => open.downloadedKB),
    times: opens.length,
  };
}
