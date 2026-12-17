/** What the words written for a new task tell the place they're written in: `written` makes the
 *  task of them, typing in it or not, `tapped` does what a tap does with nothing written, and
 *  `changed` hears the words waiting change. */
export type WordsHeard = {
  written(words: string, typing: boolean): void;
  tapped(): void;
  changed(words: string): void;
};

/** The words the Pencil writes for a new task, such as on a New task line, which wait until they
 *  make the task: once the Pencil rests with every word read, or at once with a tap, which puts the
 *  caret in it to type what couldn't be read. */
export class TaskWords {
  readonly #heard: WordsHeard;
  #words = "";
  #unread = false;
  #touched = false;

  constructor(heard: WordsHeard) {
    this.#heard = heard;
  }

  /** The words written so far. */
  get words(): string {
    return this.#words;
  }

  /** Takes the words as the Pencil's handwriting types them. */
  write(words: string): void {
    this.#words = words;
    this.#heard.changed(words);
  }

  /** Hears whether the Pencil is writing or its words are still turning into type. */
  inked(inked: boolean): void {
    if (!inked && !this.#unread && this.#words !== "") this.#make(false);
  }

  /** Hears whether words that couldn't be read wait as ink. */
  unread(unread: boolean): void {
    this.#unread = unread;
  }

  /** Hears a finger touch where the words are written, before it lets go. */
  touched(): void {
    this.#touched = this.#words !== "" || this.#unread;
  }

  /** Acts on a finger's tap, by what was written as it touched. */
  tapped(): void {
    const written = this.#touched || this.#words !== "";
    this.#touched = false;
    this.#tap(written);
  }

  /** Acts on a tap of the Pencil, as on a finger's. */
  pencilTapped(): void {
    this.#tap(this.#words !== "" || this.#unread);
  }

  /** Makes the task of the words still waiting, as the place where they're written goes. */
  leave(): void {
    if (this.#words !== "") this.#make(false);
  }

  #tap(written: boolean): void {
    if (written) this.#make(true);
    else this.#heard.tapped();
  }

  #make(typing: boolean): void {
    const words = this.#words;
    this.write("");
    this.#heard.written(words, typing);
  }
}
