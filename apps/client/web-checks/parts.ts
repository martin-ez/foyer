import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** The check files in `folder` that part `part` runs, such as `3/8`: whole files, split so each
 *  part takes about as long, by the seconds `durations.json` there gives each file. A file it
 *  doesn't list counts as an average one. */
export function checksInPart(part: string, folder: string): string[] {
  const [index, count] = partAndCount(part);
  const files = readdirSync(folder)
    .filter((name) => name.endsWith(".check.ts"))
    .sort();
  const durations: Record<string, number> = JSON.parse(
    readFileSync(path.join(folder, "durations.json"), "utf8"),
  );
  const known = files.flatMap((file) => durations[file] ?? []);
  const average = known.length ? known.reduce((sum, each) => sum + each, 0) / known.length : 1;
  const secondsOf = (file: string) => durations[file] ?? average;

  const parts = Array.from({ length: count }, () => ({ seconds: 0, files: [] as string[] }));
  const longestFirst = [...files].sort((a, b) => secondsOf(b) - secondsOf(a) || (a < b ? -1 : 1));
  for (const file of longestFirst) {
    const lightest = parts.reduce((least, each) => (each.seconds < least.seconds ? each : least));
    lightest.seconds += secondsOf(file);
    lightest.files.push(file);
  }
  return parts[index - 1]?.files.sort() ?? [];
}

function partAndCount(part: string): [number, number] {
  const [, index = "", count = ""] = /^(\d+)\/(\d+)$/.exec(part.trim()) ?? [];
  const [which, of] = [Number(index), Number(count)];
  if (!(which >= 1 && which <= of)) {
    throw new Error(
      `A part of the web checks is named as 3/8, its number out of how many: ${part}`,
    );
  }
  return [which, of];
}
