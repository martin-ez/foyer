import { existsSync, readFileSync } from "node:fs";
import { cpuSlowdown, type Opened, opensFile } from "./measure";
import { tableOf } from "./tables";
import { versionsToOpen } from "./versions";

/** Prints a table for each app the open checks opened, with every open on each network. */
export default function report() {
  if (!existsSync(opensFile)) return;
  const opened = readFileSync(opensFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Opened);
  const names = versionsToOpen().map((version) => version.name);
  for (const [app, opens] of Map.groupBy(opened, (open) => open.app)) {
    console.log(
      `Opening ${app} in a phone's viewport, with its main thread ${cpuSlowdown}× slower, in milliseconds:`,
    );
    console.table(tableOf(opens, names));
  }
}
