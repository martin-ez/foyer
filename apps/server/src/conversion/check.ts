/** What each check makes sure of, in the order the report shows them. */
export const checkNames = [
  "Nothing is unaccounted for",
  "The words match",
  "Everyone sees what they saw",
  "Today matches",
  "The calendar matches",
  "The Budget matches",
  "The pictures match",
  "The ink matches",
] as const;

export type CheckName = (typeof checkNames)[number];

/** Something a check found wrong, about something in a space of today's. */
export type Problem = { spaceId: string; words: string; detail: string };

/** How a check went: how many things it compared, and what it found wrong, the first few in full. */
export type CheckResult = {
  name: CheckName;
  compared: number;
  wrong: number;
  problems: Problem[];
};

const shownProblems = 50;

/** One check, which counts what it compares and keeps what's wrong. */
export class Check {
  readonly result: CheckResult;

  constructor(name: CheckName, from?: CheckResult) {
    this.result = from ?? { name, compared: 0, wrong: 0, problems: [] };
  }

  /** Counts one comparison, and a problem unless it holds. */
  expect(holds: boolean, spaceId: string, words: string, detail: string): void {
    this.result.compared += 1;
    if (!holds) this.fail(spaceId, words, detail);
  }

  /** Counts a problem. */
  fail(spaceId: string, words: string, detail: string): void {
    this.result.wrong += 1;
    if (this.result.problems.length < shownProblems) {
      this.result.problems.push({ spaceId, words, detail });
    }
  }
}
