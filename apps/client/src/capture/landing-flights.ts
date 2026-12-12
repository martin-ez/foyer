import { feel, reducingMotion } from "../design/motion";
import { paces } from "../design/tokens";
import type { Box } from "../page/beside-list";
import { inSight } from "./sending";

/** How a list's row of a task the capture sent stands: `away`, at no height while its sticker
 *  flies to it, `landing` as it reaches it, `dropping` into place when added quickly, `sinking`
 *  away as it's undone, or `lingering`, washed longer as the last sent once the capture closes. */
export type Landing = "away" | "landing" | "dropping" | "sinking" | "lingering";

/** The space chip of the capture that sent a task, which takes it when its list is out of sight. */
export type SpaceChip = {
  /** Calls `then` with where the chip lies in the window, or with null while it isn't shown. */
  measure(then: (box: Box | null) => void): void;
  /** Counts a task in, or back out once it's undone. */
  count(by: 1 | -1): void;
};

/** A task the capture sends where it lives: its id and title, whether it was added quickly after
 *  the last, and the chip that takes it when no list in sight shows it. */
export type Sent = { itemId: string; title: string; quickly: boolean; chip: SpaceChip };

type At =
  | "lifting"
  | "flying"
  | "toChip"
  | "landing"
  | "dropping"
  | "landed"
  | "inChip"
  | "sinking"
  | "lingering";

/** Calls `then` with where a row lies in the window, or with null while it isn't laid out. */
export type MeasureRow = (then: (row: Box | null) => void) => void;

/** A sent task on its way, as its sticker flies. */
export type Flight = Sent & {
  at: At;
  /** Whether it flies as a sticker, rather than landing with no flight. */
  flies: boolean;
  decided: boolean;
  from: Box | null;
  sheet: Box | null;
  rows: Box[];
  stickerGone: boolean;
};

type Taking = { itemIds: readonly string[]; waiting: Set<string>; remove: () => void };

const kept = 32;

/** Follows the tasks the capture sends, from the line to where they land, and back out as they're
 *  undone, and the tasks Undo puts back into the lists they left. */
export class Landings {
  #flights = new Map<string, Flight>();
  #shown = new Map<string, number>();
  #measures = new Map<string, MeasureRow[]>();
  #taking = new Map<string, Taking>();
  #comingBack = new Set<string>();
  #frame: Box = { left: 0, top: 0, width: 0, height: 0 };
  #stickers: readonly Flight[] = [];
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** The tasks flying as stickers now. */
  stickers = (): readonly Flight[] => this.#stickers;

  /** How a row of `itemId` stands as it lands, or null once it lies still. */
  landingOf(itemId: string): Landing | null {
    switch (this.#flights.get(itemId)?.at) {
      case "lifting":
      case "flying":
        return "away";
      case "landing":
        return "landing";
      case "dropping":
        return "dropping";
      case "sinking":
        return "sinking";
      case "lingering":
        return "lingering";
      default:
        return null;
    }
  }

  framed(frame: Box) {
    this.#frame = frame;
  }

  send(task: Sent) {
    const flies = !task.quickly && !reducingMotion();
    this.#flights.set(task.itemId, {
      ...task,
      at: task.quickly ? "dropping" : "lifting",
      flies,
      decided: false,
      from: null,
      sheet: null,
      rows: [],
      stickerGone: false,
    });
    this.#forgetLanded();
    if (!flies) this.#decideSoon(task.itemId);
    else setTimeout(() => this.measured(task.itemId, null, null), paces.travelIn.duration);
    this.#changed();
  }

  /** Says where the capture's sheet lay as the task was sent, and the line's words, which its
   *  sticker lifts off. With no words, the task lands with no flight. */
  measured(itemId: string, from: Box | null, sheet: Box | null) {
    const flight = this.#flights.get(itemId);
    if (!flight || flight.decided) return;
    if (sheet) flight.sheet = sheet;
    if (!flight.flies || flight.from !== null) return;
    flight.from = from;
    if (!from) {
      flight.flies = false;
      this.#decideSoon(itemId);
    }
    this.#changed();
  }

  /** Says where a row of `itemId` lies in a list in front, waiting for it. */
  waiting(itemId: string, row: Box) {
    this.#flights.get(itemId)?.rows.push(row);
  }

  /** Decides, once a sticker has lifted off the line, where it goes: the row it flies to, or
   *  null when it goes into the chip. */
  lifted(itemId: string): Box | null {
    return this.#decide(itemId);
  }

  arrived(itemId: string) {
    const flight = this.#flights.get(itemId);
    if (flight?.at !== "flying") return;
    flight.at = "landing";
    feel("land");
    this.#changed();
  }

  inChip(itemId: string) {
    const flight = this.#flights.get(itemId);
    if (flight?.at !== "toChip") return;
    flight.at = "inChip";
    flight.chip.count(1);
    feel("land");
    this.#changed();
  }

  stickerDone(itemId: string) {
    const flight = this.#flights.get(itemId);
    if (!flight || flight.stickerGone) return;
    flight.stickerGone = true;
    this.#changed();
  }

  /** Says a row of `itemId` has come to rest. */
  settled(itemId: string) {
    const flight = this.#flights.get(itemId);
    if (flight?.at !== "landing" && flight?.at !== "dropping" && flight?.at !== "lingering") return;
    if (flight.at === "dropping" && !flight.decided) return;
    flight.at = "landed";
    this.#changed();
  }

  /** Counts a row of `itemId` shown in a list in front, which `measure` measures, until the
   *  returned function is called. */
  shown(itemId: string, measure?: MeasureRow): () => void {
    this.#shown.set(itemId, (this.#shown.get(itemId) ?? 0) + 1);
    if (measure) this.#measures.set(itemId, [...(this.#measures.get(itemId) ?? []), measure]);
    return () => {
      const left = (this.#shown.get(itemId) ?? 1) - 1;
      const measures = (this.#measures.get(itemId) ?? []).filter((each) => each !== measure);
      if (measures.length > 0) this.#measures.set(itemId, measures);
      else this.#measures.delete(itemId);
      if (left > 0) this.#shown.set(itemId, left);
      else this.#shown.delete(itemId);
      if (left > 0) return;
      const at = this.#flights.get(itemId)?.at;
      if (at === "sinking") this.sunk(itemId);
      else if (at === "landing" || at === "dropping" || at === "lingering") this.settled(itemId);
    };
  }

  /** Calls `then` with where the row of `itemId` lies in a list in front, wholly in sight, or with
   *  null when no list in sight shows it. */
  rowOf(itemId: string, then: (row: Box | null) => void) {
    const [measure] = this.#measures.get(itemId) ?? [];
    if (!measure) {
      then(null);
      return;
    }
    measure((row) => then(row && inSight(row, this.#frame, null) ? row : null));
  }

  /** Says the capture has closed with `itemId` the last task it sent, whose row in sight is then
   *  washed a moment longer, so that the eye finds it. */
  lingers(itemId: string) {
    const flight = this.#flights.get(itemId);
    if (!flight || (this.#shown.get(itemId) ?? 0) === 0) return;
    if (flight.at !== "landed" && flight.at !== "landing" && flight.at !== "dropping") return;
    if (flight.at === "dropping" && !flight.decided) return;
    flight.at = "lingering";
    this.#changed();
  }

  /** Takes back tasks just sent, as Undo does: each row in sight lifts off and sinks away, and a
   *  task in the chip is counted out of it. Calls `remove` once, when they've all gone. */
  takeBack(itemIds: readonly string[], remove: () => void) {
    const waiting = new Set<string>();
    for (const itemId of itemIds) {
      const flight = this.#flights.get(itemId);
      if (!flight || flight.at === "sinking") continue;
      if (flight.at === "inChip") flight.chip.count(-1);
      const inList =
        flight.at === "landed" ||
        flight.at === "landing" ||
        flight.at === "dropping" ||
        flight.at === "lingering";
      if (inList && (this.#shown.get(itemId) ?? 0) > 0) {
        flight.at = "sinking";
        waiting.add(itemId);
      } else {
        this.#flights.delete(itemId);
      }
    }
    if (waiting.size === 0) {
      remove();
      this.#changed();
      return;
    }
    const taking = { itemIds: [...waiting], waiting, remove };
    for (const itemId of waiting) this.#taking.set(itemId, taking);
    this.#changed();
  }

  /** Says Undo is putting these tasks back into the lists they left, just before it does: for a
   *  moment, a list that comes to show one of them makes room for its row, which drops into place. */
  putBack(itemIds: readonly string[]) {
    for (const itemId of itemIds) this.#comingBack.add(itemId);
    setTimeout(() => {
      for (const itemId of itemIds) this.#comingBack.delete(itemId);
    }, paces.settle.duration);
  }

  /** Whether a row of `itemId` a list comes to show now is one Undo puts back. */
  comesBack(itemId: string): boolean {
    return this.#comingBack.has(itemId);
  }

  /** Says a row of `itemId` has sunk away. Its task goes once every task taken back with it has. */
  sunk(itemId: string) {
    const taking = this.#taking.get(itemId);
    if (!taking) return;
    taking.waiting.delete(itemId);
    if (taking.waiting.size > 0) return;
    taking.remove();
    for (const gone of taking.itemIds) {
      this.#taking.delete(gone);
      this.#flights.delete(gone);
    }
    this.#changed();
  }

  #decideSoon(itemId: string) {
    setTimeout(() => this.#decide(itemId), paces.touch.duration);
  }

  #decide(itemId: string): Box | null {
    const flight = this.#flights.get(itemId);
    if (!flight || flight.decided) return null;
    flight.decided = true;
    const row = flight.rows.find((laid) => inSight(laid, this.#frame, flight.sheet)) ?? null;
    if (flight.at === "dropping") {
      if (row === null) {
        flight.at = "inChip";
        flight.chip.count(1);
      }
    } else if (flight.at === "lifting") {
      if (flight.flies) flight.at = row ? "flying" : "toChip";
      else {
        flight.at = row ? "landing" : "inChip";
        if (!row) flight.chip.count(1);
        feel("land");
      }
    }
    this.#changed();
    return row;
  }

  #forgetLanded() {
    for (const [itemId, flight] of this.#flights) {
      if (this.#flights.size <= kept) return;
      if (flight.at === "landed" || flight.at === "inChip") this.#flights.delete(itemId);
    }
  }

  #changed() {
    const stickers = [...this.#flights.values()].filter(
      (flight) => flight.flies && flight.from !== null && !flight.stickerGone,
    );
    const same =
      stickers.length === this.#stickers.length &&
      stickers.every((flight, index) => flight === this.#stickers[index]);
    if (!same) this.#stickers = stickers;
    for (const listener of this.#listeners) listener();
  }
}
