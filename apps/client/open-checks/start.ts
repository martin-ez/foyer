import { mkdirSync, rmSync } from "node:fs";
import { resultsFolder } from "./measure";

/** Clears what the last run measured, before the open checks start. */
export default function start() {
  rmSync(resultsFolder, { recursive: true, force: true });
  mkdirSync(resultsFolder, { recursive: true });
}
