import { existsSync, readFileSync } from "node:fs";
import { type Motion, medianOf } from "./frames";
import { type Measured, motionsFile } from "./measure";

/** Prints what drew the moves the motion checks measured, then a table of every move: the median
 *  of each number over the times it was made, the worst stutter of any, and whether its response
 *  and its worst gap kept to their budgets. */
export default function report() {
  if (!existsSync(motionsFile)) return;
  const measured = readFileSync(motionsFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Measured);
  for (const drawnBy of new Set(measured.map((move) => move.drawnBy))) {
    console.log(`Drawn by ${drawnBy}`);
  }
  console.table(measured.map(summary));
}

function summary({ project, cpuSlowdown, move, budget, responseBudget, motions }: Measured) {
  const median = (pick: (motion: Motion) => number) => medianOf(motions, pick);
  const response = median((m) => m.response);
  const worstGap = median((m) => m.longestGap);
  const shown = motions.reduce((sum, motion) => sum + motion.shown, 0);
  const dropped = motions.reduce((sum, motion) => sum + motion.dropped, 0);
  return {
    move,
    on: cpuSlowdown > 1 ? `${project}, ${cpuSlowdown}× slower` : project,
    "response ms": response,
    "response budget ms": responseBudget === null ? "none" : kept(response, responseBudget),
    "duration ms": median((m) => m.duration),
    "dropped %": Math.round((dropped / Math.max(1, shown + dropped)) * 100),
    "worst gap ms": worstGap,
    "gap budget ms": kept(worstGap, budget),
    "worst gap of all ms": Math.max(...motions.map((m) => m.longestGap)),
    "longest task ms": median((m) => m.longestTask),
    "script ms": median((m) => m.work.script),
    "style+layout ms": median((m) => m.work.style + m.work.layout),
    "paint ms": median((m) => m.work.paint),
  };
}

function kept(measured: number, budget: number): number | string {
  return measured <= budget ? budget : `${budget} OVER`;
}
