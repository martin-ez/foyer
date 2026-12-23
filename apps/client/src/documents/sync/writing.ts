import { create } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  holdLifetime,
  newId,
  textOf,
  typingsPerSecond,
} from "@foyer/shared/documents";
import { ItemSetTitleSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineSetTextSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Rows } from "./rows";

/** How long after the last key what's typed is saved, in milliseconds. */
export const savePause = 1_000;

/** The longest someone types without a pause before it's saved anyway, in milliseconds. */
export const saveEvery = 10_000;

/** What writing in a line needs of sync. */
export type WritingHost = {
  /** The rows as the person sees them. */
  rows(): Rows;
  /** Whether an item can be called what's typed, or a line can say it. */
  takes(id: string, text: string): boolean;
  /** Makes a change to words, which waits like any other while there's no connection. */
  save(change: ChangeValue): void;
  /** Tells the household this device writes in a line. False when it can't be told yet. */
  hold(id: string): boolean;
  /** Shows what's typed to anyone who could see it. False when nobody could, or it can't be sent. */
  show(id: string, text: string, caret: number): boolean;
  /** Tells the household this device left the line it held, once what was typed there is sent. */
  letGo(): void;
  /** The line that keeps the words of a change to these that has no answer yet, or null. */
  keptAs(id: string): string | null;
  /** Says that the line, or what it says, isn't what was typed. */
  changed(): void;
  /** Says that the person left the line. */
  left(): void;
};

/** One person writing in a line, or in an item's title: holds it, shows what they type to others, and
 *  saves it when they pause and when they leave. */
export class Writing {
  /** The line, or the item. It becomes another line when the words came too late for this one, and
   *  the household kept them apart. */
  id: string;
  /** What the line says, with what's typed in it. */
  text: string;
  readonly #host: WritingHost;
  #isItem: boolean;
  #saved: string;
  #keptAs: string;
  #caret = 0;
  #holds = false;
  #idle = false;
  #shownAt = 0;
  #pause: Timer = null;
  #longest: Timer = null;
  #silence: Timer = null;
  #showing: Timer = null;

  constructor(host: WritingHost, id: string) {
    this.#host = host;
    this.id = id;
    this.#isItem = host.rows().item.has(id);
    this.text = this.#words() ?? "";
    this.#saved = this.text;
    this.#keptAs = host.keptAs(id) ?? newId();
    this.#waitForSilence();
    this.hold();
  }

  /** Takes in what the line says now, or that only the caret moved, counted in Unicode code
   *  points. */
  type(text: string, caret: number): void {
    const typed = text !== this.text;
    this.text = text;
    this.#caret = caret;
    this.#waitForSilence();
    this.#show();
    this.hold();
    if (!typed) return;
    clearTimeout(this.#pause ?? undefined);
    this.#pause = setTimeout(() => this.save(), savePause);
    this.#longest ??= setTimeout(() => this.save(), saveEvery);
  }

  /** Saves what was typed since the last time, if it can say that. */
  save(): void {
    clearTimeout(this.#pause ?? undefined);
    clearTimeout(this.#longest ?? undefined);
    this.#pause = null;
    this.#longest = null;
    if (this.text === this.#saved || !this.#host.takes(this.id, this.text)) return;
    const [text, was, keptAsId] = [this.text, this.#saved, this.#keptAs];
    this.#saved = text;
    this.#host.save(
      this.#isItem
        ? {
            case: "itemSetTitle",
            value: create(ItemSetTitleSchema, { itemId: this.id, title: text, was, keptAsId }),
          }
        : {
            case: "lineSetText",
            value: create(LineSetTextSchema, { lineId: this.id, text, was, keptAsId }),
          },
    );
  }

  /** Saves what was typed and lets go of the line. */
  leave(): void {
    this.stop();
    this.#host.letGo();
    this.#host.left();
  }

  /** Saves what was typed, without letting go: holding another line does. */
  stop(): void {
    this.save();
    for (const timer of [this.#silence, this.#showing]) clearTimeout(timer ?? undefined);
  }

  /** Holds the line, unless the household knows already or the person has typed nothing for a while.
   *  Called again when it couldn't be told before. */
  hold(): void {
    if (!this.#holds && !this.#idle) this.#holds = this.#host.hold(this.id);
  }

  /** Notes that someone else holds the line now, as after a minute without typing. */
  lost(): void {
    this.#holds = false;
  }

  /** Notes that the connection dropped, which lets go of the line, and saves what was typed, to send
   *  once it's back. */
  dropped(): void {
    this.#holds = false;
    this.save();
  }

  /** Takes in what changed elsewhere: goes on in the line that keeps these words if they came too
   *  late, and shows what someone else wrote here if nothing is typed over it. */
  refresh(): void {
    if (this.#host.rows().line.has(this.#keptAs)) {
      this.id = this.#keptAs;
      this.#keptAs = newId();
      if (this.#isItem) {
        this.text = textOf(this.text);
        this.#saved = textOf(this.#saved);
      }
      this.#isItem = false;
      this.#holds = false;
      this.hold();
      this.#host.changed();
      return;
    }
    const words = this.#words();
    const typed = this.text !== this.#saved || this.#host.keptAs(this.id) !== null;
    const same = this.#isItem ? this.text.trim() : this.text;
    if (words === null || words === same || typed) return;
    this.text = words;
    this.#saved = words;
    this.#host.changed();
  }

  #words(): string | null {
    const { item, line } = this.#host.rows();
    return (this.#isItem ? item.get(this.id)?.title : line.get(this.id)?.text) ?? null;
  }

  #waitForSilence(): void {
    this.#idle = false;
    clearTimeout(this.#silence ?? undefined);
    this.#silence = setTimeout(() => {
      this.save();
      this.#idle = true;
      this.#holds = false;
      this.#host.letGo();
    }, holdLifetime);
  }

  #show(): void {
    if (this.#showing) return;
    const wait = this.#shownAt + 1_000 / typingsPerSecond - Date.now();
    if (wait > 0) {
      this.#showing = setTimeout(() => {
        this.#showing = null;
        this.#show();
      }, wait);
      return;
    }
    if (!this.#host.show(this.id, this.text, this.#caret)) return;
    this.#shownAt = Date.now();
    this.#holds = true;
  }
}

type Timer = ReturnType<typeof setTimeout> | null;
