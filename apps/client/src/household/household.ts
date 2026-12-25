import { type ChangeValue, idsChangedBy, type MemberColour, memberColours } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Pen } from "../design/colours";
import { afterMoves } from "../design/stillness";
import { Connection } from "../frame/connection";
import { messages, named, withCurlyApostrophes } from "../frame/messages";
import { Store } from "../frame/store";
import type { Rows } from "../sync/rows";
import type { PictureFiles, Sync, SyncState, Writer } from "../sync/sync";
import { clock } from "./clock";
import { changesInDraft, changesPlan, rowsWithDraft } from "./drafted";
import { HouseholdView } from "./view";

type Typed = { changes: readonly ChangeValue[]; at: number };

/** The household as the pages show it, in step with `sync`. What the person does shows at once, and
 *  what comes from elsewhere waits for a move that's running, which it would make stutter. */
export class Household {
  readonly view: Store<HouseholdView>;
  /** Who else is writing where, by the line's or the item's id. */
  readonly writers = new Store<SyncState["writers"]>(new Map());
  /** The id of the line or the item that stays open to write in for a short while without a
   *  connection, or null. */
  readonly staysOpen = new Store<string | null>(null);
  /** The pictures added here that the household doesn't have yet, by picture id. */
  readonly pictures = new Store<SyncState["pictures"]>(new Map());
  readonly connection: Connection;
  /** Whether pages can show: what the device keeps is read, or on its first time, the household has
   *  sent everything or can't be reached. */
  readonly ready = new Store(false);
  /** Whether a page this device doesn't know isn't there, as far as it can tell. */
  readonly complete = new Store(false);
  /** Goes up each time the pages show something that came from elsewhere, and not from what the
   *  person does here. */
  readonly arrived = new Store(0);
  /** Signs out, which loses what waits to be sent. */
  readonly signOut: () => void;
  /** The draft of the Budget laid over the plan, or null for the plan as it is. */
  readonly draft = new Store<string | null>(null);
  readonly #sync: Sync;
  readonly #gone = new Map<string, string>();
  #typed: Typed | null = null;
  #bringBack: ((spaceId: string) => void) | null = null;
  #acts = 0;
  #hasNews = false;
  #dropWait = () => {};
  #shown: { rows: Rows; typed: unknown; draftId: string | null; today: string } | null = null;

  constructor(sync: Sync, signOut: () => void) {
    this.#sync = sync;
    this.signOut = signOut;
    this.connection = new Connection(() => sync.tryNow());
    this.view = new Store(new HouseholdView(sync.state.rows));
    this.#show();
  }

  /** The member using this device. */
  get memberId(): string {
    return this.#sync.memberId;
  }

  /** Follows the household until the function it gives is called. */
  follow(): () => void {
    this.#show();
    const stops = [
      this.#sync.subscribe(() => {
        this.#dropWait();
        if (this.#acts > 0) return this.#show();
        this.#hasNews = true;
        this.#dropWait = afterMoves(() => this.#show());
      }),
      clock.follow(() => this.#show()),
    ];
    return () => {
      for (const stop of stops) stop();
      this.#dropWait();
    };
  }

  /** Shows what came from elsewhere now, even while something moves. */
  showArrived() {
    this.#dropWait();
    this.#show();
  }

  /** Runs something the person does, whose changes show at once. */
  act<Result>(work: () => Result): Result {
    this.#acts += 1;
    try {
      return work();
    } finally {
      this.#acts -= 1;
    }
  }

  /** Makes the changes one thing the person did takes, all or none. While a draft of the Budget is
   *  open, those to the plan go in the draft. When they need a connection that isn't there, it says
   *  so and gives false, as it does for a change in an archived space. */
  make(...changes: ChangeValue[]): boolean {
    if (changes.length === 0) return true;
    if (!this.canMake(changes)) return false;
    const all = changesFrom(this.view.get(), changes);
    return all.length === 0 || this.act(() => this.#sync.make(...all));
  }

  /** Whether `make` would make these changes, once the household shows `view`. When it wouldn't, it
   *  says why. */
  canMake(changes: readonly ChangeValue[], view = this.view.get()): boolean {
    const archived = this.#archivedIn(changes, view);
    if (archived) {
      this.#sayArchived(archived);
      return false;
    }
    if (this.#sync.canMake(...changesFrom(view, changes))) return true;
    messages.say(this.#offlineWords(changes, view));
    return false;
  }

  /** Tries changes out without making any. The function it gives takes some at a time, and says what
   *  the household would show after those and all it took before. */
  tryOut(): (...changes: ChangeValue[]) => HouseholdView {
    const at = Date.now();
    let { rows } = this.#sync.state;
    let over = this.#typed?.changes ?? [];
    let view = this.view.get();
    return (...changes) => {
      const all = changesFrom(view, changes);
      const isOfDraft = ({ case: does }: ChangeValue) => does?.startsWith("draft") === true;
      rows = this.#sync.foresee(rows, all.filter(isOfDraft), at);
      over = [...over, ...all.filter((each) => !isOfDraft(each))];
      view = this.#viewOf(rows, { changes: over, at });
      return view;
    };
  }

  /** Makes changes that add a line for a picture, whose files are sent first. */
  makePicture(files: PictureFiles, ...changes: ChangeValue[]) {
    this.act(() => this.#sync.makePicture(files, ...changes));
  }

  /** The files of a picture the household doesn't have yet, or null for any other. */
  pictureFiles(pictureId: string): Promise<PictureFiles | null> {
    return this.#sync.pictureFiles(pictureId);
  }

  /** Sends a picture that couldn't be sent again. */
  tryPictureAgain(pictureId: string) {
    this.#sync.tryPictureAgain(pictureId);
  }

  /** Lays a draft of the Budget over the plan, or for null, shows the plan again. */
  openDraft(draftId: string | null) {
    messages.drop();
    this.draft.set(draftId);
    this.act(() => this.#show());
  }

  /** Shows changes nobody has made yet, only here, or none any more for null. */
  showTyped(changes: readonly ChangeValue[] | null) {
    this.#typed = changes && { changes, at: Date.now() };
    this.#show();
  }

  /** Whether an item or a line is in the Budget. */
  isInBudget(id: string): boolean {
    const { rows, budget } = this.view.get();
    const { spaceId } = rows.item.get(id) ?? rows.line.get(id) ?? {};
    return budget !== undefined && (spaceId === budget.id || id === budget.id);
  }

  /** Whether an item or a line can only change in the draft that's open. */
  isDrafted(id: string): boolean {
    return this.view.get().draft !== null && this.isInBudget(id);
  }

  /** Whether an open draft takes out an item or a line, or what it's in. */
  isTakenOut(id: string): boolean {
    const { draft, rows } = this.view.get();
    const { parentId = "" } = rows.line.get(id) ?? {};
    return [id, parentId].some((each) => draft?.marks.get(each) === "removed");
  }

  /** Who else is writing in an item's name or a line, or null. In a draft, nobody writes over
   *  anyone in the plan. */
  writerOf(id: string): Writer | null {
    return this.isDrafted(id) ? null : (this.writers.get().get(id) ?? null);
  }

  /** Whether an item or a line is in an archived space, or is one. Nothing changes there until the
   *  space is back. */
  isArchived(id: string): boolean {
    return this.#archivedSpaceOf(id) !== null;
  }

  /** Says why words that are already there can't change now. */
  sayWhyNot(id: string) {
    const archived = this.#archivedSpaceOf(id);
    if (archived) return this.#sayArchived(archived);
    const writer = this.writerOf(id);
    if (writer) return messages.say(`${this.nameOf(writer.memberId)} is writing here`);
    messages.say(this.isInBudget(id) ? offlineBudgetWords : offlineWords);
  }

  /** Has `bringBack` bring an archived space back when a message offers to, until the function it
   *  gives is called. */
  bringBackBy(bringBack: (spaceId: string) => void): () => void {
    this.#bringBack = bringBack;
    return () => {
      if (this.#bringBack === bringBack) this.#bringBack = null;
    };
  }

  /** Says that a space can't be shared until there's a connection. */
  saySharingWaits() {
    messages.say(offlineSharingWords);
  }

  /** The colour of a member's pen. */
  penOf(memberId: string): Pen {
    const colour = this.view.get().rows.member.get(memberId)?.colour ?? "";
    return isMemberColour(colour) ? colour : "blue";
  }

  /** The name a member goes by. */
  nameOf(memberId: string): string {
    return this.view.get().rows.member.get(memberId)?.name.split(" ")[0] || "Someone";
  }

  /** The names of everyone else in the household. */
  get others(): string[] {
    const ids = [...this.view.get().rows.member.keys()];
    return ids.filter((id) => id !== this.memberId).map((id) => this.nameOf(id));
  }

  /** Notes that something is gone, with the member who deleted it, or none for something that moved
   *  out of this member's sight. */
  noteGone = (id: string, memberId: string) => {
    this.#gone.set(id, memberId);
  };

  /** Who took an item away: the member who deleted it, or none when it moved out of this member's
   *  sight. Null for one this device didn't see go. */
  goneBy(id: string): string | null {
    return this.#gone.get(id) ?? null;
  }

  /** Says why the household refuses something, such as a change, in the words of its rules. */
  sayRefused = (why: string) => {
    messages.say(withCurlyApostrophes(why));
  };

  #show() {
    const { rows, loaded, complete } = this.#sync.state;
    const typed = this.#typed;
    const [draftId, { today }] = [this.draft.get(), clock.get()];
    const before = this.#shown;
    const isSame = before?.rows === rows && before.typed === typed && before.draftId === draftId;
    if (this.#hasNews) this.arrived.set(this.arrived.get() + 1);
    this.#hasNews = false;
    if (!isSame || before.today !== today) {
      this.#shown = { rows, typed, draftId, today };
      this.view.set(this.#viewOf(rows, typed));
      if (draftId !== null && !this.view.get().draft) this.#draftGone(draftId);
    }
    this.staysOpen.set(this.#sync.state.staysOpen);
    this.connection.take(this.#sync.state.connection, this.#sync.state.waiting);
    this.writers.set(this.#sync.state.writers);
    this.pictures.set(this.#sync.state.pictures);
    if (!loaded) return;
    if (complete || !this.connection.online.get()) this.complete.set(true);
    if (this.complete.get() || rows.item.size > 0) this.ready.set(true);
  }

  #viewOf(rows: Rows, typed: Typed | null): HouseholdView {
    const [last, draftId, { today }] = [this.view.get(), this.draft.get(), clock.get()];
    const laid = draftId === null ? null : rowsWithDraft(rows, draftId, today);
    const shown = this.#sync.foresee(laid?.rows ?? rows, typed?.changes ?? [], typed?.at);
    if (!laid || draftId === null) return new HouseholdView(shown, last);
    const { marks, changes: count, dropped } = laid;
    const plan = new HouseholdView(rows, last.asPlanned);
    return new HouseholdView(shown, last, { id: draftId, plan, marks, changes: count, dropped });
  }

  #draftGone(draftId: string) {
    this.draft.set(null);
    const closed = this.view.get().rows.budgetDraft.get(draftId);
    messages.say(
      closed ? `“${closed.name}” is the plan now` : "The draft is gone. The plan is as it was",
    );
  }

  #archivedSpaceOf(id: string, { rows } = this.view.get()): Item | null {
    const { spaceId = "" } = rows.item.get(id) ?? rows.line.get(id) ?? {};
    const space = rows.item.get(spaceId);
    return space?.space?.archived ? space : null;
  }

  #archivedIn(changes: readonly ChangeValue[], view: HouseholdView): Item | null {
    for (const change of changes) {
      if (change.case === "spaceSetArchived" || change.case === "spaceSetPosition") continue;
      const { parentId = "" } = (change.value ?? {}) as { parentId?: string };
      for (const id of [parentId, ...idsChangedBy(change)]) {
        const space = this.#archivedSpaceOf(id, view);
        if (space) return space;
      }
    }
    return null;
  }

  #sayArchived({ id, title }: Item) {
    messages.sayAbout(id, `${named(title)} is archived`, {
      title: "Bring back",
      go: () => this.#bringBack?.(id),
    });
  }

  #offlineWords(changes: readonly ChangeValue[], view: HouseholdView): string {
    if (changes.some((each) => each.case === "spaceSetShared")) return offlineSharingWords;
    return changes.some((each) => isOfBudget(each) || changesPlan(view, each))
      ? offlineBudgetWords
      : offlineWords;
  }
}

const offlineSharingWords = "You’re offline. Who sees a space can change once you’re back";

/** What's said when the Budget can't change without a connection. */
export const offlineBudgetWords = "You’re offline. The Budget can change once you’re back";

/** What's said when words that are already there can't change. */
export const offlineWords =
  "You’re offline. You can add lines, but not change the words already here";

function changesFrom(view: HouseholdView, changes: readonly ChangeValue[]): ChangeValue[] {
  return view.draft ? changesInDraft(view, view.draft.id, changes) : [...changes];
}

function isOfBudget({ case: does }: ChangeValue): boolean {
  return /^(budget|debt|draft)/.test(does ?? "");
}

function isMemberColour(colour: string): colour is MemberColour {
  return (memberColours as readonly string[]).includes(colour);
}
