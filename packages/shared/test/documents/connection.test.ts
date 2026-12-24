import {
  connectionCodeFrom,
  connectionCodeLetters,
  connectionNameLimit,
  connectionNameProblem,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

describe("the name of a connection", () => {
  it.each(["Sam’s laptop", "build-01", "書斎のMac", "🖥️", "x".repeat(connectionNameLimit)])(
    "can be “%s”",
    (name) => {
      expect(connectionNameProblem(name)).toBeNull();
    },
  );

  it("counts an emoji as one character", () => {
    expect(connectionNameProblem("💻".repeat(connectionNameLimit))).toBeNull();
  });

  it.each([
    ["is blank", ""],
    ["is too long", "x".repeat(connectionNameLimit + 1)],
    ["breaks the line", "Sam’s laptop\nis safe"],
    ["turns the words around it", "Sam’s \u202elaptop"],
  ])("can't be one that %s", (_, name) => {
    expect(connectionNameProblem(name)).toMatch(/^A connection's name can't .+\.$/);
  });
});

describe("the code that connects a program", () => {
  it.each(["KTRW-PLXN", "ktrw-plxn", "KTRWPLXN", " ktrw plxn ", "KTRW–PLXN"])(
    "is read from “%s”",
    (typed) => {
      expect(connectionCodeFrom(typed)).toBe("KTRW-PLXN");
    },
  );

  it.each(["", "KTRW", "KTRW-PLXNB", "KTRW-PLX1", "AEIO-UAEI"])("isn't “%s”", (typed) => {
    expect(connectionCodeFrom(typed)).toBeNull();
  });

  it("has only letters that can't be taken for digits or spell a word", () => {
    expect(connectionCodeLetters).not.toMatch(/[AEIOUY0-9]/);
  });
});
