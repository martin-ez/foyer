import { create } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import { buildsOn, type ChangeValue, idsChangedBy, newId } from "@foyer/shared";
import {
  type Change,
  ChangeSchema,
  type PushReply,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import type { Foreseen } from "./foresee";

/** The most changes a device sends at once, unless one action alone made more. */
export const pushLimit = 50;

/** A change the household refused, with why, as a sentence for the person who made it. */
export type RefusedChange = { change: ChangeValue; why: string };

/** A change with where it is among those made on the device: after those with a lower `order`. */
export type OrderedChange = { change: Change; order: number };

/** What the device's storage has to do after the outbox changed. */
export type KeptDifference = { keep: OrderedChange[]; forget: string[] };

type Entry = OrderedChange & {
  state: "waiting" | "sending" | "held" | "made";
  everSent: boolean;
  seq: number;
};

/** The changes a person made on this device that the household hasn't answered yet, in the order
 *  they were made. Those of one action are sent together. */
export class Outbox {
  #entries: Entry[] = [];
  readonly #neverMade = new Map<string, Entry[]>();
  #lastOrder = 0;

  /** Puts in changes the device kept from before, ahead of those made since. They may have been sent
   *  already, so they stay as they are, but for those `neverSent` picks out. */
  restore(kept: readonly OrderedChange[], neverSent: (change: ChangeValue) => boolean): void {
    const known = new Set(this.#entries.map(({ change }) => change.changeId));
    const restored = kept.filter(({ change }) => !known.has(change.changeId));
    this.#entries.unshift(
      ...restored.map(({ change, order }) => ({
        change,
        order,
        state: "waiting" as const,
        everSent: !neverSent(change.change),
        seq: 0,
      })),
    );
    this.#lastOrder = Math.max(this.#lastOrder, ...restored.map(({ order }) => order));
  }

  /** Adds the changes of one thing a person did. One that only changes or takes back something not
   *  sent yet is folded into it, and bringing back something deleted before it was sent makes it
   *  again. */
  add(values: readonly ChangeValue[], now: number): KeptDifference {
    const [value] = values;
    const folded = value && values.length === 1 ? this.#fold(value, now) : null;
    if (folded) return folded;
    const actionId = values.length > 1 ? newId() : "";
    const keep = values.map((change) => {
      const made = { changeId: newId(), actionId, at: timestampFromMs(now), change };
      this.#lastOrder = Math.max(this.#lastOrder + 1, now);
      return { change: create(ChangeSchema, made), order: this.#lastOrder };
    });
    this.#entries.push(
      ...keep.map((made) => ({ ...made, state: "waiting" as const, everSent: false, seq: 0 })),
    );
    return { keep, forget: [] };
  }

  /** Takes the next changes to send, whole actions at a time. Leaves those that wait for someone to
   *  leave a line and those `isReady` turns down, with what builds on them. */
  take(isReady: (change: ChangeValue) => boolean): Change[] {
    const taken: Entry[] = [];
    const waiting = new Set<string>();
    for (const action of this.#actions()) {
      const goes = action.every(
        ({ state, change }) =>
          state === "waiting" && isReady(change.change) && !buildsOn(change.change, waiting),
      );
      if (goes) {
        if (taken.length > 0 && taken.length + action.length > pushLimit) break;
        taken.push(...action);
      } else {
        for (const { change } of action)
          for (const id of idsChangedBy(change.change)) waiting.add(id);
      }
    }
    for (const entry of taken) {
      entry.state = "sending";
      entry.everSent = true;
    }
    return taken.map(({ change }) => change);
  }

  /** Takes in the household's answer to a push. A change it made is still foreseen until `caughtUp`
   *  says its rows are here. */
  answered({ results }: PushReply): { forget: string[]; refused: RefusedChange[] } {
    const answers = new Map(results.map(({ changeId, result }) => [changeId, result]));
    const forget: string[] = [];
    const refused: RefusedChange[] = [];
    this.#entries = this.#entries.filter((entry) => {
      if (entry.state !== "sending") return true;
      const { changeId, change } = entry.change;
      const answer = answers.get(changeId);
      if (answer?.case === "seq") {
        entry.state = "made";
        entry.seq = Number(answer.value);
        forget.push(changeId);
        return true;
      }
      if (answer?.case === "refused") {
        refused.push({ change, why: answer.value });
        forget.push(changeId);
        return false;
      }
      entry.state = answer?.case === "held" ? "held" : "waiting";
      return true;
    });
    return { forget, refused };
  }

  /** Drops the changes made up to a number, whose rows the device has. */
  caughtUp(seq: number): void {
    this.#entries = this.#entries.filter((entry) => entry.state !== "made" || entry.seq > seq);
  }

  /** Makes every change without an answer wait to be sent again, as after a connection drops. */
  sendAgain(): void {
    for (const entry of this.#entries) if (entry.state !== "made") entry.state = "waiting";
  }

  /** Lets the changes that waited for someone to leave a line try again. */
  tryHeld(): void {
    for (const entry of this.#entries) if (entry.state === "held") entry.state = "waiting";
  }

  /** The changes to foresee: all that the household can be expected to make now, which leaves out
   *  those that wait for someone to leave a line. */
  foreseen(): Foreseen[] {
    const waiting = new Set<string>();
    return this.#actions().flatMap((action) => {
      const held = action.some(
        ({ state, change }) => state === "held" || buildsOn(change.change, waiting),
      );
      if (held) {
        for (const { change } of action)
          for (const id of idsChangedBy(change.change)) waiting.add(id);
        return [];
      }
      return action.map(({ change }) => ({
        change: change.change,
        at: change.at ? timestampMs(change.at) : 0,
      }));
    });
  }

  /** Whether something was made on this device and the household hasn't said it has it. One that was
   *  deleted before it was sent counts, since it's made afresh when it's brought back. */
  isMaking(id: string): boolean {
    if (this.#neverMade.has(id)) return true;
    return this.#unanswered().some(({ change: { change } }) => makes(change, id));
  }

  /** Whether something was made on this device and hasn't been sent since the last connection. */
  hasUnsentMaking(id: string): boolean {
    return this.#unsent().some((change) => makes(change, id));
  }

  /** Whether a change to something hasn't been sent since the last connection. */
  hasUnsent(id: string): boolean {
    return this.#unsent().some((change) => idsChangedBy(change).includes(id));
  }

  /** The id of the line that keeps the words of the last unanswered change to what something says, if
   *  they come too late, or null without one. */
  wordsKeptAs(id: string): string | null {
    const words = this.#unanswered().flatMap(({ change: { change } }) => {
      if (change.case === "lineSetText" && change.value.lineId === id) return change.value.keptAsId;
      if (change.case === "itemSetTitle" && change.value.itemId === id)
        return change.value.keptAsId;
      return [];
    });
    return words.at(-1) || null;
  }

  /** The unanswered changes that show pictures, by the picture's id. */
  pictures(): Map<string, ChangeValue> {
    return new Map(
      this.#unanswered().flatMap(({ change: { change } }) =>
        change.case === "lineCreate" && change.value.picture
          ? [[change.value.picture.pictureId, change] as const]
          : [],
      ),
    );
  }

  /** How many things a person did still wait for the household, and when the first was done. */
  waiting(): { count: number; since: number | null } {
    const actions = this.#actions().filter((action) =>
      action.some(({ state }) => state !== "made"),
    );
    const at = actions[0]?.[0]?.change.at;
    return { count: actions.length, since: at ? timestampMs(at) : null };
  }

  #unsent(): ChangeValue[] {
    return this.#entries
      .filter(({ state }) => state === "waiting" || state === "held")
      .map(({ change: { change } }) => change);
  }

  #unanswered(): Entry[] {
    return this.#entries.filter(({ state }) => state !== "made");
  }

  #actions(): Entry[][] {
    const actions: Entry[][] = [];
    for (const entry of this.#entries) {
      const { actionId } = entry.change;
      const last = actions.at(-1);
      if (last && actionId !== "" && last[0]?.change.actionId === actionId) last.push(entry);
      else actions.push([entry]);
    }
    return actions;
  }

  #fold(value: ChangeValue, now: number): KeptDifference | null {
    if (value.case === "lineSetText" || value.case === "itemSetTitle")
      return this.#foldWords(value, now);
    const [id = ""] = idsChangedBy(value);
    const neverMade = value.case === "restore" ? this.#neverMade.get(id) : undefined;
    if (neverMade) {
      this.#neverMade.delete(id);
      this.#entries.push(...neverMade);
      return { keep: neverMade, forget: [] };
    }
    const about = this.#entries.filter(({ change }) => buildsOn(change.change, new Set([id])));
    const last = about.at(-1);
    if (last?.change.actionId !== "") return null;
    const { change } = last.change;
    if (value.case === "restore") {
      const canTakeBack = !last.everSent || last.state === "held";
      return change.case === "delete" && canTakeBack ? this.#takeBack([last]) : null;
    }
    if (last.everSent) return null;
    if (value.case === "itemUntick") {
      const same = change.case === "itemTick" && change.value.occurrence === value.value.occurrence;
      return same ? this.#takeBack([last]) : null;
    }
    if (value.case === "delete") {
      const [first] = about;
      const onlyHere = about.every(
        ({ everSent, change: { change } }) =>
          !everSent &&
          idsChangedBy(change).includes(id) &&
          !(change.case === "itemCreate" && change.value.seriesId !== ""),
      );
      if (!first || !makes(first.change.change, id) || !onlyHere) return null;
      this.#neverMade.set(id, about);
      return this.#takeBack(about);
    }
    return null;
  }

  #foldWords(value: ChangeValue, now: number): KeptDifference | null {
    const [id = ""] = idsChangedBy(value);
    const last = this.#entries.findLast(({ change }) => idsChangedBy(change.change)[0] === id);
    if (!last || last.everSent || last.change.actionId !== "") return null;
    const folded = withWordsOf(value, last.change.change);
    if (!folded) return null;
    const at = makes(folded, id) ? last.change.at : timestampFromMs(now);
    last.change = create(ChangeSchema, { ...last.change, at, change: folded });
    return { keep: [last], forget: [] };
  }

  #takeBack(entries: readonly Entry[]): KeptDifference {
    this.#entries = this.#entries.filter((entry) => !entries.includes(entry));
    return { keep: [], forget: entries.map(({ change }) => change.changeId) };
  }
}

function makes(change: ChangeValue, id: string): boolean {
  const making = ["itemCreate", "lineCreate", "spaceCreate"].includes(change.case ?? "");
  return making && idsChangedBy(change)[0] === id;
}

function withWordsOf(from: ChangeValue, change: ChangeValue): ChangeValue | null {
  if (from.case === "lineSetText") {
    const { text } = from.value;
    if (change.case === "lineCreate") return { ...change, value: { ...change.value, text } };
    if (change.case === "lineSetText") return { ...change, value: { ...change.value, text } };
  }
  if (from.case === "itemSetTitle") {
    const { title } = from.value;
    if (change.case === "itemCreate") return { ...change, value: { ...change.value, title } };
    if (change.case === "itemSetTitle") return { ...change, value: { ...change.value, title } };
    if (change.case === "spaceCreate")
      return { ...change, value: { ...change.value, name: title } };
  }
  return null;
}
