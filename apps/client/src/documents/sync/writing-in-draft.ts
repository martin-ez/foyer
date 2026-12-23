import { type ChangeValue, change } from "@foyer/shared/documents";
import { savePause } from "./writing";

/** One person writing in the name of an item or in a line of a draft of the Budget. It's saved when
 *  they pause and when they leave, and nobody else sees it before. */
export class WritingInDraft {
  readonly id: string;
  /** What it says, with what's typed in it. */
  text: string;
  readonly #isItem: boolean;
  readonly #save: (change: ChangeValue) => boolean;
  #saved: string;
  #pause: ReturnType<typeof setTimeout> | undefined;

  /** `save` makes a change in the draft, and says whether it could. */
  constructor(
    { id, text, isItem }: { id: string; text: string; isItem: boolean },
    save: (change: ChangeValue) => boolean,
  ) {
    this.id = id;
    this.text = text;
    this.#saved = text;
    this.#isItem = isItem;
    this.#save = save;
  }

  /** Takes in what it says now. */
  type(text: string): void {
    if (text === this.text) return;
    this.text = text;
    clearTimeout(this.#pause);
    this.#pause = setTimeout(() => this.save(), savePause);
  }

  /** Saves what was typed since the last time. */
  save(): void {
    clearTimeout(this.#pause);
    const { id, text } = this;
    if (text === this.#saved) return;
    const isSaved = this.#save(
      this.#isItem
        ? change({ case: "itemSetTitle", value: { itemId: id, title: text } })
        : change({ case: "lineSetText", value: { lineId: id, text } }),
    );
    if (isSaved) this.#saved = text;
  }

  /** Saves what was typed, once the person leaves. */
  leave(): void {
    this.save();
  }
}
