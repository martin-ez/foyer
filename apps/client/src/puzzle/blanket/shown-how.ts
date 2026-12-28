import type { Blanket, BlanketTwist } from "@foyer/shared";
import type { Drawn } from "../../design/drawn-square";
import { twistWords } from "./board-words";

/** Something Blanket explains: what it's called, what it says, and a small board that shows it. */
export type ShownExplained = { name: string; says: string; shows: ShownHow };

/** A small board that a blanket is made on by itself: the squares each cloth goes to, and where it
 *  comes from, in squares from the top left corner. */
export type ShownHow = {
  blanket: Blanket;
  cut: number;
  goes: readonly { corner: number; from: Drawn }[];
};

const rules: readonly ShownExplained[] = [
  {
    name: "Lay every cloth on the board",
    says: "Drag them into place. They don’t turn.",
    shows: {
      blanket: { size: 3, numbers: "111111000", cloths: ["d-", "3-"], twist: null },
      cut: 0,
      goes: [
        { corner: 0, from: { x: 1, y: -2.2 } },
        { corner: 3, from: { x: -1, y: 2.6 } },
      ],
    },
  },
  {
    name: "The number is how many cloths go there",
    says: "Where cloths overlap, each of them counts.",
    shows: {
      blanket: { size: 3, numbers: "010121010", cloths: ["3-", "e|"], twist: null },
      cut: 0,
      goes: [
        { corner: 3, from: { x: -2.6, y: 1 } },
        { corner: 1, from: { x: 2.6, y: 1 } },
      ],
    },
  },
  {
    name: "A square that’s done loses its number",
    says: "When they’re all gone, the blanket is finished.",
    shows: {
      blanket: { size: 3, numbers: "110121011", cloths: ["a-", "a|"], twist: null },
      cut: 0,
      goes: [
        { corner: 0, from: { x: -2.4, y: -1 } },
        { corner: 4, from: { x: 2.8, y: 2 } },
      ],
    },
  },
];

const twists: Record<BlanketTwist["is"], ShownHow> = {
  cat: {
    blanket: {
      size: 3,
      numbers: "221221000",
      cloths: ["3-", "3-", "a|"],
      twist: { is: "cat", squares: [3, 4] },
    },
    cut: 0,
    goes: [
      { corner: 0, from: { x: 0, y: -2.2 } },
      { corner: 3, from: { x: 3.2, y: 1 } },
      { corner: 0, from: { x: -2.6, y: 0 } },
    ],
  },
  ribbon: {
    blanket: {
      size: 3,
      numbers: "110110011",
      cloths: ["s|", "2-"],
      twist: { is: "ribbon" },
    },
    cut: 0,
    goes: [
      { corner: 0, from: { x: 3.2, y: 0 } },
      { corner: 3, from: { x: -2.4, y: 1 } },
    ],
  },
  scissors: {
    blanket: {
      size: 3,
      numbers: "111001000",
      cloths: [],
      twist: { is: "scissors", long: "4|" },
    },
    cut: 3,
    goes: [
      { corner: 0, from: { x: -0.16, y: 2.4 } },
      { corner: 5, from: { x: 2.46, y: 2.4 } },
    ],
  },
};

/** How to play, with the day's twist last when it has one. */
export function rulesWith(twist: BlanketTwist["is"] | null): readonly ShownExplained[] {
  return twist === null ? rules : [...rules, explainedTwist(twist)];
}

/** What a twist asks for. */
export function explainedTwist(twist: BlanketTwist["is"]): ShownExplained {
  const { name, asks } = twistWords[twist];
  return { name, says: asks, shows: twists[twist] };
}
