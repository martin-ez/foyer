import type { MessageInitShape } from "@bufbuild/protobuf";
import { liveLimitLiftsAt, lockRenewal, pointsPerSecond } from "@foyer/shared";
import type {
  DeviceMessageSchema,
  HouseholdMessage,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";

/** Someone else on the device's page, and where they last pointed on it, in points from its
 *  top-left corner, or null before they point and while the day's limit is reached. */
export type OnPage = { memberId: string; position: { x: number; y: number } | null };

/** A line someone else is writing in, which nobody else can change meanwhile. */
export type HeldLine = { lineId: string; memberId: string };

/** What someone else is typing in a line they're writing in: the line as it would be saved, a
 *  text block's or list line's Markdown or a task's title, and where their caret is, in code points
 *  from the start of the line as typed. */
export type LiveLine = { memberId: string; text: string; caret: number };

/** Where a line the device's person writes in is: on the device's page, or in its list. */
export type LivePlace = "page" | "list";

/** What the device knows of the live lane. */
export type LiveState = {
  /** The page the device is on, or null. */
  pageId: string | null;
  /** The other members on the page, each once, as the household last said. */
  here: OnPage[];
  /** Whether the household's limit for positions and typing is reached for the day, until
   *  midnight UTC. */
  limited: boolean;
  /** The lines the page shows that others are writing in, as the household last said. */
  held: HeldLine[];
  /** The space whose list the device is in, or null. */
  listSpaceId: string | null;
  /** The other members in the list, each once, as the household last said. */
  inList: readonly string[];
  /** The lines of the list that others are writing in, as the household last said. */
  listHeld: HeldLine[];
  /** What others are typing in the lines they hold on the page and in the list, by line. */
  liveLines: ReadonlyMap<string, LiveLine>;
};

/** What the live lane says of the device's page: what a page shows. */
export type PageOnLane = Pick<LiveState, "pageId" | "here" | "limited" | "held" | "liveLines">;

/** What the live lane says of the device's list: what a list, or a document in it, shows. */
export type ListOnLane = Pick<
  LiveState,
  "listSpaceId" | "inList" | "listHeld" | "limited" | "liveLines"
>;

/** The shortest time between two positions the device sends, and between two typings. */
export const pointInterval = 1000 / pointsPerSecond;

type DeviceMessageInit = MessageInitShape<typeof DeviceMessageSchema>["message"];

type Typing = { lineId: string; text: string; caret: number };

const noLiveLines: ReadonlyMap<string, LiveLine> = new Map();

/** Tells the household where the device is, where it points, which line its person writes in and
 *  what they type there, the last two only while someone else is there, and keeps what the household
 *  says of who else is there, where they write and what they type. */
export class LiveLane {
  readonly #send: (message: DeviceMessageInit) => void;
  readonly #listeners = new Set<() => void>();
  #pageId: string | null = null;
  #listSpaceId: string | null = null;
  readonly #listViews = new Map<string, number>();
  #active = true;
  #connected = false;
  #here: OnPage[] = [];
  #held: HeldLine[] = [];
  #inList: readonly string[] = [];
  #listHeld: HeldLine[] = [];
  #liveLines: ReadonlyMap<string, LiveLine> = noLiveLines;
  #writing: { lineId: string; place: LivePlace } | null = null;
  #lockedAt = Number.NEGATIVE_INFINITY;
  #limitLiftsAt = 0;
  #lastPointAt = Number.NEGATIVE_INFINITY;
  #waiting: { x: number; y: number } | null = null;
  #pointTimer: ReturnType<typeof setTimeout> | undefined;
  #lastTypingAt = Number.NEGATIVE_INFINITY;
  #lastTyping: Typing | null = null;
  #shown: Typing | null = null;
  #waitingTyping: Typing | null = null;
  #typingTimer: ReturnType<typeof setTimeout> | undefined;
  #liftTimer: ReturnType<typeof setTimeout> | undefined;
  #state: LiveState;
  #pageState: PageOnLane;
  #listState: ListOnLane;

  /** `send` sends a message on the device's sync connection. */
  constructor(send: (message: DeviceMessageInit) => void) {
    this.#send = send;
    this.#state = this.#currentState();
    this.#pageState = pageSliceOf(this.#state);
    this.#listState = listSliceOf(this.#state);
  }

  /** What the device knows now. The same object until something changes. */
  readonly getState = (): LiveState => this.#state;

  /** What the device knows of its page now, its lines' typing only. The same object until that
   *  changes, so a page doesn't follow what happens in the list. */
  readonly getPageState = (): PageOnLane => this.#pageState;

  /** What the device knows of its list now, its lines' typing only. The same object until that
   *  changes, so a list doesn't follow what happens on the page. */
  readonly getListState = (): ListOnLane => this.#listState;

  /** Calls a listener whenever the state changes, until the returned function is called. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Puts the device on a page, leaving the one it was on, and the line its person was writing in
   *  there. */
  enter(pageId: string): void {
    if (pageId === this.#pageId) return;
    this.#pageId = pageId;
    this.#stopWritingIn("page");
    this.#forgetPage();
    this.#sendPlace();
    this.#changed();
  }

  /** Takes the device off a page, unless it has already moved on to another one. */
  leave(pageId: string): void {
    if (pageId !== this.#pageId) return;
    this.#pageId = null;
    this.#stopWritingIn("page");
    this.#forgetPage();
    this.#sendPlace();
    this.#changed();
  }

  /** Puts the device in a space's list, leaving the one it was in, and the line its person was
   *  writing in there. Each view that shows the list enters it, and the device stays in it until the
   *  last of them leaves. */
  enterList(spaceId: string): void {
    this.#listViews.set(spaceId, (this.#listViews.get(spaceId) ?? 0) + 1);
    this.#moveToList(spaceId);
  }

  /** Says a view that showed a space's list no longer does. Once none does, takes the device out of
   *  the list, into one another view still shows, unless it has already moved on to another. */
  leaveList(spaceId: string): void {
    const views = (this.#listViews.get(spaceId) ?? 0) - 1;
    if (views > 0) {
      this.#listViews.set(spaceId, views);
      return;
    }
    this.#listViews.delete(spaceId);
    if (spaceId !== this.#listSpaceId) return;
    this.#moveToList([...this.#listViews.keys()].at(-1) ?? null);
  }

  #moveToList(spaceId: string | null): void {
    if (spaceId === this.#listSpaceId) return;
    this.#listSpaceId = spaceId;
    this.#stopWritingIn("list");
    this.#forgetList();
    this.#sendPlace();
    this.#changed();
  }

  /** Follows whether the app is in the foreground: going to the background leaves the page and
   *  the list, and coming back enters them again. */
  setActive(active: boolean): void {
    if (active === this.#active) return;
    const wasThere = this.#isThere();
    this.#active = active;
    if (wasThere) {
      this.#forgetPage();
      this.#forgetList();
      this.#send({ case: "leave", value: {} });
    } else if (this.#isThere()) {
      this.#sendPlace();
      this.#lockAgain();
    }
    this.#changed();
  }

  /** Says the device's person is writing in a line on its page or in its list, so nobody else can
   *  change it, leaving the line they were in; or, with null, that they're in none. */
  write(lineId: string | null, place: LivePlace = "page"): void {
    if (lineId === this.#writing?.lineId && (lineId === null || place === this.#writing.place)) {
      return;
    }
    const was = this.#writing;
    this.#writing = lineId === null ? null : { lineId, place };
    this.#lastTyping = null;
    this.#shown = null;
    this.#dropWaitingTyping();
    if (lineId !== null && this.#isAt(place)) this.#lock(lineId);
    else if (lineId === null && was !== null && this.#isAt(was.place)) {
      this.#send({ case: "unlock", value: { lineId: was.lineId } });
    }
  }

  /** Says the device's person left a line, unless they're already writing in another. */
  stopWriting(lineId: string): void {
    if (lineId === this.#writing?.lineId) this.write(null);
  }

  /** Hears that the device's person typed in a line, and says again that they're writing there,
   *  at most every `lockRenewal`, so the line stays theirs while they type. */
  typed(lineId: string, place: LivePlace = "page"): void {
    if (lineId !== this.#writing?.lineId) this.write(lineId, place);
    else if (this.#isAt(place) && Date.now() - this.#lockedAt >= lockRenewal) this.#lock(lineId);
  }

  /** Shows the others there the line its person writes in, as it would be saved, and their caret,
   *  until the day's limit is reached. One that comes sooner than `pointInterval` after the last
   *  waits until then, replaced by any that come after it. */
  showTyping(lineId: string, text: string, caret: number): void {
    const typing = { lineId, text, caret };
    this.#shown = typing;
    const last = this.#waitingTyping ?? this.#lastTyping;
    if (!this.#canType(lineId) || (last && sameTyping(last, typing))) return;
    const wait = this.#lastTypingAt + pointInterval - Date.now();
    if (wait <= 0) {
      this.#sendTyping(typing);
      return;
    }
    this.#waitingTyping = typing;
    this.#typingTimer ??= setTimeout(() => {
      this.#typingTimer = undefined;
      const waiting = this.#waitingTyping;
      this.#waitingTyping = null;
      if (waiting && this.#canType(waiting.lineId)) this.#sendTyping(waiting);
    }, wait);
  }

  /** Says where the device is pointing on its page, in points from its top-left corner, when
   *  someone else is there. A position that comes sooner than `pointInterval` after the last one
   *  sent waits until then, replaced by any that come after it. */
  point(x: number, y: number): void {
    if (!this.#canPoint()) return;
    const wait = this.#lastPointAt + pointInterval - Date.now();
    if (wait <= 0) {
      this.#sendPoint(x, y);
      return;
    }
    this.#waiting = { x, y };
    this.#pointTimer ??= setTimeout(() => {
      this.#pointTimer = undefined;
      const waiting = this.#waiting;
      this.#waiting = null;
      if (waiting && this.#canPoint()) this.#sendPoint(waiting.x, waiting.y);
    }, wait);
  }

  /** Enters the device's page and list again once its connection is open, with the line its
   *  person is writing in. */
  connected(): void {
    this.#connected = true;
    this.#liftLimitLater();
    if (this.#isThere()) {
      this.#sendPlace();
      this.#lockAgain();
    }
    this.#changed();
  }

  /** Forgets who else is on the page and in the list once the connection closes. */
  disconnected(): void {
    this.#connected = false;
    this.#forgetPage();
    this.#forgetList();
    clearTimeout(this.#liftTimer);
    this.#changed();
  }

  /** Keeps what the household says on the live lane. Returns whether the message was one. */
  receive(message: HouseholdMessage["message"]): boolean {
    switch (message.case) {
      case "here": {
        const { pageId, listSpaceId, members } = message.value;
        if (listSpaceId !== "") {
          if (listSpaceId !== this.#listSpaceId || !this.#isThere()) return true;
          this.#inList = sameOrNewList(
            this.#inList,
            members.map(({ memberId }) => memberId),
          );
          this.#showAgain();
          break;
        }
        if (pageId !== this.#pageId || !this.#isThere()) return true;
        this.#here = members.map(({ memberId, position }) => ({
          memberId,
          position: position && !this.#isLimited() ? { x: position.x, y: position.y } : null,
        }));
        this.#showAgain();
        break;
      }
      case "pointed": {
        const { memberId, x, y } = message.value;
        this.#limitLiftsAt = 0;
        this.#here = this.#here.map((each) =>
          each.memberId === memberId ? { memberId, position: { x, y } } : each,
        );
        break;
      }
      case "liveLimit":
        this.#limitLiftsAt = liveLimitLiftsAt(Date.now());
        this.#waiting = null;
        this.#dropWaitingTyping();
        this.#here = this.#here.map(({ memberId }) => ({ memberId, position: null }));
        this.#liftLimitLater();
        break;
      case "locks": {
        const { pageId, listSpaceId } = message.value;
        const lines = message.value.lines.map(({ lineId, memberId }) => ({ lineId, memberId }));
        if (listSpaceId !== "") {
          if (listSpaceId !== this.#listSpaceId || !this.#isThere()) return true;
          this.#listHeld = sameOrNewList(this.#listHeld, lines);
        } else {
          if (pageId !== this.#pageId || !this.#isThere()) return true;
          this.#held = sameOrNewList(this.#held, lines);
        }
        this.#keepLiveLines();
        break;
      }
      case "typed": {
        const { memberId, lineId, text, caret } = message.value;
        if (!this.#isThere()) return true;
        this.#limitLiftsAt = 0;
        const next = new Map(this.#liveLines);
        next.set(lineId, { memberId, text, caret });
        this.#liveLines = next;
        break;
      }
      default:
        return false;
    }
    this.#changed();
    return true;
  }

  #isThere(): boolean {
    return (this.#pageId !== null || this.#listSpaceId !== null) && this.#active && this.#connected;
  }

  #isAt(place: LivePlace): boolean {
    const id = place === "page" ? this.#pageId : this.#listSpaceId;
    return id !== null && this.#active && this.#connected;
  }

  #canPoint(): boolean {
    return this.#isAt("page") && this.#here.length > 0 && !this.#isLimited();
  }

  #canType(lineId: string): boolean {
    const writing = this.#writing;
    if (writing?.lineId !== lineId || !this.#isAt(writing.place) || this.#isLimited()) return false;
    return writing.place === "page" ? this.#here.length > 0 : this.#inList.length > 0;
  }

  #isLimited(): boolean {
    return Date.now() < this.#limitLiftsAt;
  }

  #liftLimitLater(): void {
    clearTimeout(this.#liftTimer);
    if (this.#isLimited()) {
      this.#liftTimer = setTimeout(() => this.#changed(), this.#limitLiftsAt - Date.now());
    }
  }

  #sendPlace(): void {
    if (!this.#active || !this.#connected) return;
    if (this.#pageId === null && this.#listSpaceId === null) {
      this.#send({ case: "leave", value: {} });
      return;
    }
    const pageId = this.#pageId ?? "";
    const value =
      this.#listSpaceId === null ? { pageId } : { pageId, listSpaceId: this.#listSpaceId };
    this.#send({ case: "enter", value });
  }

  #stopWritingIn(place: LivePlace): void {
    if (this.#writing?.place !== place) return;
    this.#writing = null;
    this.#lastTyping = null;
    this.#shown = null;
    this.#dropWaitingTyping();
  }

  #showAgain(): void {
    const shown = this.#shown;
    if (shown && this.#lastTyping === null) this.showTyping(shown.lineId, shown.text, shown.caret);
  }

  #lock(lineId: string): void {
    this.#lockedAt = Date.now();
    this.#send({ case: "lock", value: { lineId } });
  }

  #lockAgain(): void {
    const writing = this.#writing;
    if (writing !== null && this.#isAt(writing.place)) this.#lock(writing.lineId);
  }

  #sendPoint(x: number, y: number): void {
    this.#lastPointAt = Date.now();
    this.#send({ case: "point", value: { x, y } });
  }

  #sendTyping(typing: Typing): void {
    this.#lastTypingAt = Date.now();
    this.#lockedAt = this.#lastTypingAt;
    this.#lastTyping = typing;
    this.#send({ case: "typing", value: typing });
  }

  #dropWaitingTyping(): void {
    this.#waitingTyping = null;
    clearTimeout(this.#typingTimer);
    this.#typingTimer = undefined;
  }

  #forgetPage(): void {
    this.#here = [];
    this.#held = [];
    this.#waiting = null;
    clearTimeout(this.#pointTimer);
    this.#pointTimer = undefined;
    this.#keepLiveLines();
  }

  #forgetList(): void {
    this.#inList = [];
    this.#listHeld = [];
    this.#keepLiveLines();
  }

  #keepLiveLines(): void {
    if (this.#liveLines.size === 0) return;
    const holders = new Map(
      [...this.#held, ...this.#listHeld].map(({ lineId, memberId }) => [lineId, memberId]),
    );
    const kept = [...this.#liveLines].filter(
      ([lineId, { memberId }]) => holders.get(lineId) === memberId,
    );
    if (kept.length < this.#liveLines.size) {
      this.#liveLines = kept.length === 0 ? noLiveLines : new Map(kept);
    }
  }

  #changed(): void {
    this.#state = this.#currentState();
    this.#pageState = sameOrNew(this.#pageState, pageSliceOf(this.#state));
    this.#listState = sameOrNew(this.#listState, listSliceOf(this.#state));
    for (const listener of this.#listeners) listener();
  }

  #currentState(): LiveState {
    return {
      pageId: this.#pageId,
      here: this.#here,
      limited: this.#isLimited(),
      held: this.#held,
      listSpaceId: this.#listSpaceId,
      inList: this.#inList,
      listHeld: this.#listHeld,
      liveLines: this.#liveLines,
    };
  }
}

function pageSliceOf({ pageId, here, limited, held, liveLines }: LiveState): PageOnLane {
  return { pageId, here, limited, held, liveLines: liveIn(liveLines, held) };
}

function listSliceOf(state: LiveState): ListOnLane {
  const { listSpaceId, inList, listHeld, limited, liveLines } = state;
  return { listSpaceId, inList, listHeld, limited, liveLines: liveIn(liveLines, listHeld) };
}

function liveIn(
  liveLines: ReadonlyMap<string, LiveLine>,
  held: readonly HeldLine[],
): ReadonlyMap<string, LiveLine> {
  if (liveLines.size === 0 || held.length === 0) return noLiveLines;
  const lines = held.flatMap(({ lineId }) => {
    const live = liveLines.get(lineId);
    return live ? [[lineId, live] as const] : [];
  });
  return lines.length === 0 ? noLiveLines : new Map(lines);
}

function sameOrNew<Slice extends object>(was: Slice, next: Slice): Slice {
  const same = (Object.keys(next) as (keyof Slice)[]).every((key) => {
    const a = was[key];
    const b = next[key];
    if (!(a instanceof Map) || !(b instanceof Map)) return a === b;
    return a.size === b.size && [...b].every(([lineId, live]) => a.get(lineId) === live);
  });
  return same ? was : next;
}

function sameOrNewList<List extends readonly (string | HeldLine)[]>(was: List, next: List): List {
  const same = was.length === next.length && next.every((each, index) => sameIn(each, was[index]));
  return same ? was : next;
}

function sameIn(a: string | HeldLine, b: string | HeldLine | undefined): boolean {
  if (typeof a === "string" || typeof b !== "object") return a === b;
  return a.lineId === b.lineId && a.memberId === b.memberId;
}

function sameTyping(a: Typing, b: Typing): boolean {
  return a.lineId === b.lineId && a.text === b.text && a.caret === b.caret;
}
