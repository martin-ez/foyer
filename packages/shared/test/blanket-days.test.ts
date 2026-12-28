import { describe, expect, it } from "vitest";
import {
  type Blanket,
  blanketTwists,
  type Cloth,
  clothsOf,
  isTied,
  lengthOfStrip,
  placeOnBoard,
  squaresOfCloth,
  squaresUnder,
  writeBlanket,
} from "../src/blanket";
import { blanketKindOf, blanketOf, makeBlanketOf } from "../src/blanket-days";
import { addDays, daysBetween } from "../src/dates";

const monday = "2027-01-04";
const weeks = 45;
const days = Array.from({ length: weeks * 7 }, (_, index) => addDays(monday, index));
const blankets = new Map(days.map((day) => [day, blanketOf(day)]));

const week = [
  { size: 4, cloths: 5, hardness: [4, 14], twist: null },
  { size: 4, cloths: 5, hardness: [8, 25], cut: { cloths: 3, long: 5 } },
  { size: 5, cloths: 6, hardness: [22, 50], cut: { cloths: 4, long: 6 } },
  { size: 5, cloths: 7, hardness: [45, 90], twist: null },
  { size: 5, cloths: 7, hardness: [60, 120], cut: { cloths: 4, long: 6 } },
  { size: 5, cloths: 7, hardness: [90, 170], cut: { cloths: 5, long: 6 } },
  { size: 5, cloths: 8, hardness: [140, 300], cut: { cloths: 5, long: 6 } },
] as const;

const asksOf = (day: string) => week[daysBetween(monday, day) % 7] as (typeof week)[number];

const pinned = [
  ["2027-01-04", '{"n":4,"s":"1201221112220021","c":["c-","k-","e-","f-","g|"]}'],
  ["2027-01-05", '{"n":4,"s":"1100223212220011","c":["k|","a-","i|","i|","t-"]}'],
  ["2027-01-06", '{"n":5,"s":"1111000012012211231001210","c":["c-","c-","f-","g|"],"long":"6-"}'],
  [
    "2027-01-07",
    '{"n":5,"s":"0011121132212311123100010","c":["b-","c|","a-","a-","j-","e-","g-"]}',
  ],
  [
    "2027-01-08",
    '{"n":5,"s":"1311112121142210011000000","c":["k-","a|","j-","j-","d-","e|","f|"],"cat":11}',
  ],
  [
    "2027-01-09",
    '{"n":5,"s":"1110114321112210331001100","c":["b|","c|","k-","a-","j-","e|","u-"]}',
  ],
  [
    "2027-01-10",
    '{"n":5,"s":"0100011100011202244211111","c":["c-","k-","a-","d-","g|"],"long":"6|"}',
  ],
  ["2027-01-11", '{"n":4,"s":"0110223122222010","c":["b-","k|","a-","e-","e-"]}'],
  ["2027-01-12", '{"n":4,"s":"2220112023212210","c":["b|","c-","i|","j-","g-"],"cat":13}'],
  ["2027-01-13", '{"n":5,"s":"0000112201222111133111110","c":["b-","c-","c-","s-","d-","e|"]}'],
  [
    "2027-01-14",
    '{"n":5,"s":"1110023200102111122211211","c":["b|","b|","a-","j|","d-","f|","g|"]}',
  ],
  ["2027-01-15", '{"n":5,"s":"1111011121224110021000110","c":["b-","k|","i|","j|"],"long":"6|"}'],
  [
    "2027-01-16",
    '{"n":5,"s":"0211023221021100211001210","c":["c-","i|","j-","d-","d-","e|","g|"],"cat":8}',
  ],
  [
    "2027-01-17",
    '{"n":5,"s":"0012211222003110031201431","c":["b-","a-","a-","i-","j|","j|","p-","d-"]}',
  ],
] as const;

describe("the blanket of a day", () => {
  it.each(pinned)("stays the same on %s", (day, written) => {
    expect(writeBlanket(blanketOf(day))).toBe(written);
  });

  it("has its weekday's board and cloths, with a twist on every day but Monday and Thursday", () => {
    for (const [day, { size, numbers, cloths, twist }] of blankets) {
      const asks = asksOf(day);
      const cut = twist?.is === "scissors" && "cut" in asks ? asks.cut : null;
      expect(size, day).toBe(asks.size);
      expect(numbers, day).toMatch(new RegExp(`^[0-4]{${size * size}}$`));
      expect(cloths, day).toHaveLength(cut ? cut.cloths : asks.cloths);
      if (cut && twist?.is === "scissors") expect(lengthOfStrip(twist.long)).toBe(cut.long);
      expect(twist === null, day).toBe("twist" in asks);
      expect(cloths.filter(isTied), day).toHaveLength(twist?.is === "ribbon" ? 1 : 0);
    }
  });

  it("has a size, cloths and a twist that are known before it's made", () => {
    for (const [day, blanket] of blankets) {
      const { size, twist } = blanket;
      const cloths = clothsOf(blanket, 1).length;
      expect(blanketKindOf(day), day).toEqual({ size, cloths, twist: twist?.is ?? null });
    }
  });

  it("has every twist on each weekday with one within three weeks", () => {
    for (const weekday of [1, 2, 4, 5, 6]) {
      const twists = [0, 1, 2].map((each) => blankets.get(addDays(monday, each * 7 + weekday)));
      expect(twists.map((blanket) => blanket?.twist?.is).sort()).toEqual([...blanketTwists].sort());
    }
  });

  it("has a board in one piece with few gaps, and no shape more than twice", () => {
    for (const [day, { size, numbers, cloths, twist }] of blankets) {
      const gaps = [...numbers].filter((number) => number === "0").length;
      expect(gaps / (size * size), day).toBeLessThanOrEqual(0.35);
      expect(piecesOf(size, numbers), day).toBe(1);
      const shapes = Map.groupBy(cloths, ([shape]) => shape);
      expect(Math.max(...[...shapes.values()].map((alike) => alike.length)), day).toBeLessThan(3);
      if (twist?.is !== "cat") continue;
      const [left, right] = twist.squares;
      expect([right - left, right % size > 0], day).toEqual([1, true]);
      expect(Number(numbers[left]) + Number(numbers[right]), day).toBeGreaterThanOrEqual(3);
    }
  });

  it("has exactly one answer", () => {
    for (const [day, blanket] of blankets) {
      expect(answersBySquare(blanket), day).toHaveLength(1);
    }
  }, 60_000);

  it("is as hard as its weekday asks", () => {
    for (const [day, blanket] of blankets) {
      const [least, most] = asksOf(day).hardness;
      const hardness = Math.floor(1 / chanceOf(blanket) + 1e-6);
      expect(hardness, day).toBeGreaterThanOrEqual(least);
      expect(hardness, day).toBeLessThanOrEqual(most);
    }
  }, 60_000);

  it("never comes twice", () => {
    expect(new Set([...blankets.values()].map(writeBlanket)).size).toBe(days.length);
  });

  it("doesn't change with how its making is spread out", () => {
    const making = makeBlanketOf(monday);
    const others = makeBlanketOf(addDays(monday, 6));
    for (;;) {
      others.next();
      const { done, value } = making.next();
      if (!done) continue;
      expect(value).toEqual(blankets.get(monday));
      return;
    }
  });
});

function piecesOf(size: number, numbers: string): number {
  const left = new Set([...numbers].flatMap((number, square) => (number === "0" ? [] : [square])));
  const take = (square: number) => {
    if (!left.delete(square)) return;
    if (square % size > 0) take(square - 1);
    if (square % size < size - 1) take(square + 1);
    take(square - size);
    take(square + size);
  };
  let pieces = 0;
  for (const square of left) {
    take(square);
    pieces++;
  }
  return pieces;
}

function waysToCut(blanket: Blanket): readonly (readonly Cloth[])[] {
  const { twist, cloths } = blanket;
  if (twist?.is !== "scissors") return [cloths];
  const long = lengthOfStrip(twist.long);
  const cuts = Array.from({ length: long - 1 }, (_, index) => index + 1);
  return cuts.map((cut) => clothsOf(blanket, Math.min(cut, long - cut)));
}

function placesOf(blanket: Blanket, cloth: Cloth): number[][] {
  return [...blanket.numbers]
    .map((_, square) => squaresUnder(blanket, cloth, placeOnBoard(blanket, square)))
    .filter((under) => under !== null);
}

function answersBySquare(blanket: Blanket): string[] {
  const hidden = new Set<number>(blanket.twist?.is === "cat" ? blanket.twist.squares : []);
  const answers = new Set<string>();
  for (const cloths of waysToCut(blanket)) {
    const left = [...blanket.numbers].map(Number);
    const places = new Map(cloths.map((cloth) => [cloth, placesOf(blanket, cloth)]));
    const seen = new Set<string>();
    const cover = (beside: readonly Cloth[], laid: readonly string[]) => {
      const state = [...laid].sort().join(" ");
      if (seen.has(state)) return;
      seen.add(state);
      const waiting = left.findIndex((number, square) => number > 0 && !hidden.has(square));
      if (waiting < 0 && beside.length === 0) answers.add(state);
      const covered = left.reduce((sum, number, at) => sum + (hidden.has(at) ? 0 : number), 0);
      const most = beside.reduce((sum, cloth) => sum + squaresOfCloth(cloth).length, 0);
      if (covered > most) return;
      for (const cloth of new Set(beside)) {
        const others = beside.toSpliced(beside.indexOf(cloth), 1);
        for (const under of places.get(cloth) ?? []) {
          const isHere = waiting < 0 || under.includes(waiting);
          const fits = under.every((square) => hidden.has(square) || (left[square] ?? 0) > 0);
          if (!isHere || !fits) continue;
          for (const square of under) left[square] = (left[square] ?? 0) - 1;
          cover(others, [...laid, `${cloth}${under.join()}`]);
          for (const square of under) left[square] = (left[square] ?? 0) + 1;
        }
      }
    };
    cover(cloths, []);
  }
  return [...answers];
}

function chanceOf(blanket: Blanket): number {
  const hidden: readonly number[] = blanket.twist?.is === "cat" ? blanket.twist.squares : [];
  const left = [...blanket.numbers].map(Number);
  const finish = (cloths: readonly Cloth[], before: Cloth | null, from: number): number => {
    const [cloth, ...others] = cloths;
    if (!cloth) return left.every((number, at) => number <= 0 || hidden.includes(at)) ? 1 : 0;
    const fits = placesOf(blanket, cloth).flatMap((under, place) =>
      (cloth !== before || place >= from) &&
      under.every((square) => (left[square] ?? 0) > 0 || hidden.includes(square))
        ? [{ under, place }]
        : [],
    );
    let chance = 0;
    for (const { under, place } of fits) {
      for (const square of under) left[square] = (left[square] ?? 0) - 1;
      chance += finish(others, cloth, place) / fits.length;
      for (const square of under) left[square] = (left[square] ?? 0) + 1;
    }
    return chance;
  };
  const ways = waysToCut(blanket);
  return ways.reduce((sum, cloths) => sum + finish(cloths, null, 0) / ways.length, 0);
}
