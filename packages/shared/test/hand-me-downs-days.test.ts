import { describe, expect, it } from "vitest";
import { addDays } from "../src/dates";
import { type HandMeDowns, wordBoard } from "../src/hand-me-downs";
import {
  handMeDownsKindOf,
  handMeDownsOf,
  makeHandMeDownsOf,
  type WordLists,
} from "../src/hand-me-downs-days";
import * as en from "../src/words/en";
import * as es from "../src/words/es";

const monday = "2026-12-28";
const days = Array.from({ length: 30 * 7 }, (_, index) => addDays(monday, index));

const week = [
  { boards: ["line of four"], hardness: [5, 9] },
  { boards: ["ring of three", "diamond"], hardness: [8, 13] },
  { boards: ["line of five", "two families joining"], hardness: [10, 17] },
  { boards: ["ring of four"], hardness: [13, 22] },
  { boards: ["meeting in the middle", "out from the middle"], hardness: [15, 26] },
  { boards: ["family tree"], hardness: [18, 34] },
  { boards: ["ring of five"], hardness: [21, 40] },
] as const;

type Pinned = readonly (readonly [day: string, words: string, answer: string])[];

const pinnedInEnglish: Pinned = [
  ["2026-12-28", "train hype some ends", "rain type home sends"],
  ["2026-12-29", "joking crew were seen", "join grew week screen"],
  ["2026-12-30", "pace near slot text sake", "ace ear plot next stakes"],
  ["2026-12-31", "beef sell them mount", "been fell stem mouth"],
  ["2027-01-01", "cute acted minor house self", "acute cited nor mouse shelf"],
  ["2027-01-02", "eager move fast ties acts", "age over east times facts"],
  ["2027-01-03", "goal bring bust smart fate", "golf brain bugs start mate"],
  ["2027-01-04", "many legs lion sold", "may lens long solid"],
  ["2027-01-05", "mean tier fund", "menu tear find"],
  ["2027-01-06", "eyes miss lady forth were", "yes mess laid forty where"],
  ["2027-01-07", "tank rare idea climb", "bank rate ride claim"],
  ["2027-01-08", "wider lock away seeks swing", "wide rock always weeks sing"],
  ["2027-01-09", "totally wall east heat very", "total ally last wheat every"],
  ["2027-01-10", "fort leads file plane looks", "fork least fled plain loose"],
];

const pinnedInSpanish: Pinned = [
  ["2026-12-28", "sido tomar cinco dice", "ido tomas circo dicen"],
  ["2026-12-29", "fibra pila gano cuan", "iba fila gran ocupan"],
  ["2026-12-30", "amas seco fiel baja daba", "mas eco fila basa dejaba"],
  ["2026-12-31", "fruta votos haria olas", "rutas fotos varia hola"],
  ["2027-01-01", "cabo cobra respeto bases haran", "acabo cobre resto pases habran"],
  ["2027-01-02", "autobus miro caro dira vete", "autos muro cabo diria verte"],
  ["2027-01-03", "amado pista arte dama andan", "mando pasta aire data manda"],
  ["2027-01-04", "salta beber patio pido", "alta bebes parto pidio"],
  ["2027-01-05", "vean usar leal", "vela usan real"],
  ["2027-01-06", "diera vias segun cama pesa", "dira veas segui aman pesca"],
  ["2027-01-07", "metro causo fiel pisos", "metio curso fila pesos"],
  ["2027-01-08", "olas lista rios viven sere", "las listo varios viene ser"],
  ["2027-01-09", "torres ante maiz tren oral", "tres note raiz traen moral"],
  ["2027-01-10", "meses hora disco prisa patas", "estes mora dicho risas papas"],
];

const languages = [
  { language: "en", lists: en, alphabet: "abcdefghijklmnopqrstuvwxyz", pinned: pinnedInEnglish },
  { language: "es", lists: es, alphabet: "abcdefghijklmnñopqrstuvwxyz", pinned: pinnedInSpanish },
] as const;

describe("the day of a puzzle", () => {
  it("has its weekday's board, taking turns by week where there are two", () => {
    days.forEach((day, index) => {
      const { boards } = week[index % 7] as (typeof week)[number];
      expect(boards, day).toContain(handMeDownsKindOf(day).board);
      const after = handMeDownsKindOf(addDays(day, 7)).board;
      expect(after === handMeDownsKindOf(day).board, day).toBe(boards.length === 1);
    });
  });

  it("is in Spanish one day in ten", () => {
    const tenYears = Array.from({ length: 3652 }, (_, index) => addDays(monday, index));
    const spanish = tenYears.filter((day) => handMeDownsKindOf(day).language === "es");
    expect(spanish.length / tenYears.length).toBeCloseTo(0.1, 1);
  });

  it("doesn't change with how its making is spread out", () => {
    const making = makeHandMeDownsOf(monday, en);
    const others = makeHandMeDownsOf(addDays(monday, 1), en);
    for (;;) {
      others.next();
      const { done, value } = making.next();
      if (!done) continue;
      expect(value).toEqual(handMeDownsOf(monday, en));
      return;
    }
  });
});

describe.each(languages)("the puzzles in $language", ({ language, lists, alphabet, pinned }) => {
  const puzzles = new Map(days.map((day) => [day, handMeDownsOf(day, lists, language)]));
  const common = new Set(wordsIn(lists.common));
  const usual = new Set([...common, ...wordsIn(lists.fairlyCommon)]);
  const real = new Set([...usual, ...wordsIn(lists.rare)]);

  it.each(pinned)("stay the same on %s", (day, words, answer) => {
    const puzzle = puzzles.get(day) as HandMeDowns;
    expect(puzzle.words.join(" ")).toBe(words);
    expect(answersTo(puzzle, usual)[0]).toMatch(new RegExp(` ${answer}$`));
  });

  it("are of their day's board, with common words that are all different", () => {
    for (const [day, { board, words, becomes, ...puzzle }] of puzzles) {
      expect(board, day).toBe(handMeDownsKindOf(day).board);
      expect(puzzle.language).toBe(language);
      expect(words).toHaveLength(wordBoard(board).rows.flat().length);
      expect(becomes).toHaveLength(words.length);
      expect(new Set(words).size, day).toBe(words.length);
      expect(words.filter((word) => !common.has(word))).toEqual([]);
    }
  });

  it("have words of 4 or 5 letters, of up to 7 that hand on two, and of 4 side by side", () => {
    for (const [day, { board, words }] of puzzles) {
      const { rows, arrows } = wordBoard(board);
      words.forEach((word, at) => {
        const isBeside = rows.some((row) => row.length > 1 && row.includes(at));
        const handsOnTwo = arrows.filter(({ from }) => from === at).length > 1;
        const [least, most] = isBeside ? [4, 4] : handsOnTwo ? [5, 7] : [4, 5];
        expect(word.length, `${day} ${word}`).toBeGreaterThanOrEqual(least);
        expect(word.length, `${day} ${word}`).toBeLessThanOrEqual(most);
      });
    }
  });

  it("have exactly one answer among the words people know", () => {
    for (const [day, puzzle] of puzzles) expect(answersTo(puzzle, usual), day).toHaveLength(1);
  });

  it("are as hard as their weekday asks", () => {
    days.forEach((day, index) => {
      const [least, most] = (week[index % 7] as (typeof week)[number]).hardness;
      const met = boardsMetIn(puzzles.get(day) as HandMeDowns, usual, alphabet);
      expect(met, day).toBeGreaterThanOrEqual(least);
      expect(met, day).toBeLessThanOrEqual(most);
    });
  }, 60_000);

  it("know every real word that each word can become", () => {
    for (const [day, puzzle] of puzzles) {
      const { arrows } = wordBoard(puzzle.board);
      puzzle.words.forEach((word, at) => {
        const given = arrows.filter(({ from }) => from === at).length;
        const froms = arrows.filter(({ to }) => to === at).map(({ from }) => puzzle.words[from]);
        const all = everyWay(froms.map((from) => [...(from as string)])).flatMap((gets) =>
          everyWay(Array.from({ length: given }, () => [...word])).flatMap((gives) =>
            turnsInto(word, gets, gives),
          ),
        );
        const become = [...new Set(all)].filter((one) => one !== word && real.has(one));
        expect([...(puzzle.becomes[at] ?? [])].sort(), `${day} ${word}`).toEqual(become.sort());
      });
    }
  });

  it("start with no word of the six days before, and none comes twice", () => {
    const all = [...puzzles.values()].map(({ words }) => words);
    all.forEach((words, index) => {
      const before = all.slice(Math.max(0, index - 6), index).flat();
      expect(
        words.filter((word) => before.includes(word)),
        days[index],
      ).toEqual([]);
    });
    expect(new Set(all.map((words) => [...words].sort().join(" "))).size).toBe(all.length);
  });
});

function wordsIn(list: WordLists["common"]): string[] {
  return list.split(/\s+/).filter((word) => word !== "");
}

function answersTo({ board, words }: HandMeDowns, known: ReadonlySet<string>): string[] {
  const { arrows } = wordBoard(board);
  const letters = arrows.map(({ from }) => [...new Set(words[from] as string)]);
  const already = new Map<string, string[]>();
  return everyWay(letters).flatMap((carried) => {
    const each = words.map((word, at) => {
      const gets = arrows.flatMap(({ to }, arrow) => (to === at ? [carried[arrow] as string] : []));
      const gives = arrows.flatMap(({ from }, arrow) =>
        from === at ? [carried[arrow] as string] : [],
      );
      const key = `${at} ${gets} ${gives}`;
      const found =
        already.get(key) ??
        turnsInto(word, gets, gives).filter((one) => one !== word && known.has(one));
      already.set(key, found);
      return found;
    });
    return everyWay(each).map((become) => `${carried.join("")} ${become.join(" ")}`);
  });
}

function boardsMetIn(
  { board, words }: HandMeDowns,
  known: ReadonlySet<string>,
  alphabet: string,
): number {
  const { arrows } = wordBoard(board);
  const ways = words.map((word, at) => {
    const comes = arrows.flatMap(({ to }, arrow) => (to === at ? [arrow] : []));
    const leaves = arrows.flatMap(({ from }, arrow) => (from === at ? [arrow] : []));
    const letters = [
      ...comes.map(() => [...alphabet]),
      ...leaves.map(() => [...new Set(word)] as string[]),
    ];
    const can = everyWay(letters).filter((carried) =>
      turnsInto(word, carried.slice(0, comes.length), carried.slice(comes.length)).some(
        (one) => one !== word && known.has(one),
      ),
    );
    return { on: [...comes, ...leaves], can };
  });
  ways.sort((one, other) => one.can.length - other.can.length);
  let boards: ReadonlyMap<number, string>[] = [new Map()];
  let met = 0;
  for (const { on, can } of ways) {
    boards = boards.flatMap((carried) =>
      can
        .filter((letters) =>
          on.every((arrow, at) => (carried.get(arrow) ?? letters[at]) === letters[at]),
        )
        .map(
          (letters) =>
            new Map([
              ...carried,
              ...on.map((arrow, at) => [arrow, letters[at] as string] as const),
            ]),
        ),
    );
    met += boards.length;
  }
  return met;
}

function turnsInto(word: string, gets: readonly string[], gives: readonly string[]): string[] {
  let all = new Set([word]);
  for (const letter of gives) {
    all = new Set(
      [...all].flatMap((one) =>
        [...one].flatMap((has, at) =>
          has === letter ? [one.slice(0, at) + one.slice(at + 1)] : [],
        ),
      ),
    );
  }
  for (const letter of gets) {
    all = new Set(
      [...all].flatMap((one) =>
        [...one, ""].map((_, at) => one.slice(0, at) + letter + one.slice(at)),
      ),
    );
  }
  return [...all];
}

function everyWay<T>(choices: readonly (readonly T[])[]): T[][] {
  return choices.reduce<T[][]>(
    (ways, next) => ways.flatMap((way) => next.map((one) => [...way, one])),
    [[]],
  );
}
