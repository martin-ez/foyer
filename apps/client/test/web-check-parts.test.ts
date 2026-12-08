import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checksInPart } from "../web-checks/parts";

function checksFolder(files: string[], durations: Record<string, number>): string {
  const folder = mkdtempSync(path.join(tmpdir(), "web-check-parts-"));
  for (const file of files) writeFileSync(path.join(folder, file), "");
  writeFileSync(path.join(folder, "durations.json"), JSON.stringify(durations));
  return folder;
}

function allParts(count: number, folder: string): string[][] {
  return Array.from({ length: count }, (_, index) => checksInPart(`${index + 1}/${count}`, folder));
}

describe("checksInPart", () => {
  it("puts every check file in one part only, and nothing else in the folder", () => {
    const files = ["a.check.ts", "b.check.ts", "c.check.ts", "d.check.ts", "e.check.ts"];
    const folder = checksFolder([...files, "helpers.ts"], { "a.check.ts": 30, "b.check.ts": 5 });

    const parts = allParts(3, folder);

    expect(parts.flat().sort()).toEqual(files);
  });

  it("splits the files so that each part takes about as long, however many files that is", () => {
    const folder = checksFolder(
      ["long.check.ts", "a.check.ts", "b.check.ts", "c.check.ts", "d.check.ts"],
      {
        "long.check.ts": 120,
        "a.check.ts": 30,
        "b.check.ts": 30,
        "c.check.ts": 30,
        "d.check.ts": 30,
      },
    );

    expect(allParts(2, folder)).toEqual([
      ["long.check.ts"],
      ["a.check.ts", "b.check.ts", "c.check.ts", "d.check.ts"],
    ]);
  });

  it("counts a file it has no time for as an average one", () => {
    const folder = checksFolder(["a.check.ts", "b.check.ts", "c.check.ts", "new.check.ts"], {
      "a.check.ts": 30,
      "b.check.ts": 20,
      "c.check.ts": 10,
    });

    expect(allParts(2, folder)).toEqual([
      ["a.check.ts", "c.check.ts"],
      ["b.check.ts", "new.check.ts"],
    ]);
  });

  it("refuses a part that isn't one of the parts", () => {
    const folder = checksFolder(["a.check.ts"], {});

    for (const part of ["0/8", "9/8", "three", ""]) {
      expect(() => checksInPart(part, folder)).toThrow(/named as 3\/8/);
    }
  });
});
