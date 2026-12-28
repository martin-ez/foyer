import type { ComponentType } from "react";
import type { Hue } from "../design/colours";
import type { ItemIcon } from "../design/item-icons";
import type { Connection } from "./connection";
import type { Trail } from "./trail";

/** What the frame needs to know of a page: its name, the colour it's known by, what decides the
 *  shapes of its watercolour, and whether it's a place of the menu or an item in one. */
export type PageFacts = { name: string; hue: Hue; seed: string; kind: "place" | "item" };

/** A space in the menu, with the icon someone picked for it, if any. `stays` says that it's always in
 *  the same place there. */
export type MenuSpace = {
  id: string;
  name: string;
  hue: Hue;
  icon: ItemIcon | null;
  stays?: boolean;
};

/** What the menu lists besides what's always there: the Budget and this person's Habits, once they're
 *  here, and the spaces, the `shared` apart from `mine`. `settingsNeeds` says what in Settings needs
 *  a look, such as "close to today’s limit", which puts a dot on it. */
export type MenuContents = {
  leftToday: number;
  inInbox: number;
  hasBudget: boolean;
  hasHabits: boolean;
  shared: MenuSpace[];
  mine: MenuSpace[];
  archived: MenuSpace[];
  settingsNeeds?: string | null;
};

/** Part of some words, from one letter up to another. */
export type Stretch = { from: number; to: number };

/** A page search found: the part of its name that has the words someone typed, or its line that
 *  matches best, with what that says and where it has the words. That line has no id when it isn't
 *  one someone wrote. */
export type Found = {
  id: string;
  inName?: Stretch;
  line?: { id: string | null; words: string; at?: Stretch };
};

/** Lists what a search finds, best first, in the household as it is when it's called. */
export type Lists = () => readonly Found[];

/** What a search finds: at once, what has the words, and then the same with what's close to their
 *  meaning, which fails when the household doesn't answer. */
export type Finds = {
  byWords: Lists;
  withMeaning: (signal: AbortSignal) => Promise<Lists>;
};

/** Every page there is, for the frame to open, name and list. */
export type Library = {
  /** The connection to the household, which the Offline sign shows. */
  connection: Connection;
  /** The page `id`, or null when there's none. Above the page `below`, the calendar goes by that
   *  day's month. */
  factsOf: (id: string, below?: string) => PageFacts | null;
  /** The same as a hook, which follows it as it changes. */
  useFacts: (id: string, below?: string) => PageFacts | null;
  /** The way to a page through the places it lives in, or null when there's none. */
  wayTo: (id: string) => Trail | null;
  /** The page that stands beside the place `id` on a wide screen while nothing is open from it, or
   *  null when none does. There's no way to it but that place. */
  besideOf: (id: string) => string | null;
  /** Whether the page `id` has the whole width beside the menu of a wide screen, as nothing should
   *  stand beside a puzzle that someone plays there. */
  isWhole: (id: string) => boolean;
  /** Whether someone can add to the page `id`. */
  takesMore: (id: string) => boolean;
  /** What the menu lists, as a hook, so the menu follows it as it changes. `open` says whether it
   *  takes touches, and `seen` whether any of it is in sight: until then it can follow later. */
  useMenu: (open: boolean, seen: boolean) => MenuContents;
  /** The pages opened lately, the last one first. */
  opened: () => Found[];
  /** Searches for what someone typed, or gives null when that's too short to look for. */
  search: (typed: string) => Finds | null;
  /** Tints the line of a page that search found, for a moment. */
  tintLine: (pageId: string, lineId: string) => void;
  /** Adds a task to this person's Inbox, and says so. */
  addToInbox: (title: string) => void;
  /** Starts something new on the page `id`. */
  add: (id: string) => void;
  /** Starts a new space, and opens its page. */
  addSpace: () => void;
  /** Puts a space after another one in this person's menu, or first for null. Says whether it
   *  could. */
  orderSpace: (id: string, after: string | null) => boolean;
  /** Brings an archived space back to the menu. */
  bringBack: (id: string) => void;
  /** The tools for whoever is writing on a page, over everything on it. */
  Tools: ComponentType;
  /** What someone writes with across a wide screen, over the menu beside the columns too. */
  Across: ComponentType;
  /** What covers the whole screen, such as a picture someone opened. */
  Over: ComponentType;
  /** The mark a page is known by, as large as in a list. */
  PageMark: ComponentType<{ id: string }>;
  /** What's on the page `id`. */
  Page: ComponentType<{ id: string }>;
  /** The row of something search found. */
  FoundRow: ComponentType<{ found: Found; onOpen: () => void }>;
};
