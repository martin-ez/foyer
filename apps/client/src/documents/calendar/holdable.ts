import type { WhenValue } from "@foyer/shared/documents";
import type { Hue } from "../design/colours";

/** Where something lies across its day, as styles say it. */
export type Lies = {
  left: `${number}%`;
  right: `${number}%`;
  marginLeft: number;
  marginRight: number;
};

/** What someone can hold: a date of an item, where the timeline has it, or that it's not on it. */
export type Holdable = {
  id: string;
  place: string;
  occurrence: string;
  when: WhenValue;
  name: string;
  hue: Hue;
  /** How long it lasts there, in minutes. */
  minutes: number;
  /** Where it starts, in minutes, and how it lies across its day, or null for something without an
   *  hour. */
  on: { at: number; lies: Lies } | null;
  /** Whether it can only be on a day, as a bill is, and never at an hour. */
  isTimeless?: boolean;
};
