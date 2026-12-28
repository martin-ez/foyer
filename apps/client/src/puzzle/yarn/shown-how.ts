import type { Axis, Puzzle, Twist } from "@foyer/shared";
import { twistWords } from "./board-words";

/** Something Yarn explains: what it's called, what it says, and a small board that shows it. */
export type ShownExplained = { name: string; says: string; shows: ShownHow };

/** A small board that slides by itself: a puzzle, what slides on it, and whether that ends with what
 *  it's about, as the board shows when nothing moves. */
export type ShownHow = {
  puzzle: Puzzle;
  goes: readonly (readonly [axis: Axis, line: number, by: number])[];
  endsRight: boolean;
};

const rules: readonly ShownExplained[] = [
  {
    name: "Slide a row or a column",
    says: "What goes off one side comes back on the other.",
    shows: {
      puzzle: { size: 3, edge: "AC><CB><BA><", squares: "021120110", twist: null },
      goes: [["row", 1, 1]],
      endsRight: true,
    },
  },
  {
    name: "Join each yarn to its two buttons",
    says: "It follows the squares, so every slide sends it a new way.",
    shows: {
      puzzle: { size: 2, edge: "><AABB><", squares: "1202", twist: null },
      goes: [["row", 0, 1]],
      endsRight: true,
    },
  },
  {
    name: "Keep the colours from crossing",
    says: "A yarn can cross itself, and loose grey yarn doesn’t count.",
    shows: {
      puzzle: { size: 2, edge: "><AB><BA", squares: "2100", twist: null },
      goes: [["row", 0, 1]],
      endsRight: true,
    },
  },
];

const twists: Record<Twist["is"], ShownHow> = {
  beads: {
    puzzle: {
      size: 3,
      edge: "><><><><AABB",
      squares: "121211002",
      twist: {
        is: "beads",
        beads: [
          { square: 3, yarn: 0 },
          { square: 4, yarn: 1 },
        ],
      },
    },
    goes: [["row", 1, 1]],
    endsRight: true,
  },
  pin: {
    puzzle: {
      size: 3,
      edge: "<AABB><><><>",
      squares: "210011202",
      twist: { is: "pin", square: 4 },
    },
    goes: [
      ["row", 1, 1],
      ["row", 0, 1],
    ],
    endsRight: false,
  },
  loose: {
    puzzle: { size: 3, edge: "><><><BB><AA", squares: "211220012", twist: { is: "loose" } },
    goes: [["row", 0, 1]],
    endsRight: true,
  },
  tied: {
    puzzle: {
      size: 3,
      edge: "<BA><><AB><>",
      squares: "220012112",
      twist: { is: "tied", axis: "row", first: 0 },
    },
    goes: [["row", 0, 1]],
    endsRight: true,
  },
  cat: {
    puzzle: {
      size: 3,
      edge: "><><BAAB><><",
      squares: "002010212",
      twist: { is: "cat", walk: [0, 1, 4, 3] },
    },
    goes: [
      ["row", 2, 1],
      ["row", 2, -1],
      ["column", 2, 1],
      ["column", 2, -1],
    ],
    endsRight: false,
  },
};

/** How to play, with the day's twist last when it has one. */
export function rulesWith(twist: Twist["is"] | null): readonly ShownExplained[] {
  if (twist === null) return rules;
  const own = twist === "loose" ? rules.map(withoutLoose) : rules;
  return [...own, explainedTwist(twist)];
}

/** What a twist asks for. */
export function explainedTwist(twist: Twist["is"]): ShownExplained {
  const { name, asks } = twistWords[twist];
  return { name, says: asks, shows: twists[twist] };
}

function withoutLoose(rule: ShownExplained): ShownExplained {
  return rule.says.includes("grey") ? { ...rule, says: "A yarn can cross itself." } : rule;
}
