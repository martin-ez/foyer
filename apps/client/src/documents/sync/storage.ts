/** A row as a device keeps it: its key, the number of its last change, and the row as the household
 *  sent it, or null for one that's gone. */
export type KeptRow = { key: string; seq: number; row: Uint8Array | null };

/** How far a device's copy of the household has got. */
export type CopyState = {
  /** The store the copy came from. */
  generation: string;
  /** Where the next pull goes on from. */
  cursor: number;
  /** Whether it has ever held everything the member sees. */
  complete: boolean;
  /** Whether it was sent kinds of row this app doesn't know. The next launch pulls everything again,
   *  in case it's of an app that does. */
  lacksRows: boolean;
  /** The spaces to pull whole, since what's in them came into sight after the device passed it. */
  spacesToPull: string[];
};

/** A copy of a store that holds nothing yet. */
export function emptyCopy(generation: string): CopyState {
  return { generation, cursor: 0, complete: false, lacksRows: false, spacesToPull: [] };
}

/** Whether a kept copy gets as far as another once it has the rows after a cursor, and wasn't further
 *  already. */
export function reaches(kept: CopyState, from: number, next: CopyState): boolean {
  return kept.cursor >= from && next.cursor >= kept.cursor;
}

/** A change that isn't answered yet, by its id, as it's sent. Those with a lower `order` were made
 *  before. */
export type KeptChange = { changeId: string; order: number; change: Uint8Array };

/** The files of a picture that isn't in the household yet. */
export type KeptPicture = {
  pictureId: string;
  picture: Uint8Array;
  thumbnail: Uint8Array;
  uploaded: boolean;
};

/** What wasn't in the household when the app last closed: the changes no other open tab is sending, in
 *  the order they were made, and which pictures' files are still here. */
export type Unsent = {
  changes: KeptChange[];
  pictures: Omit<KeptPicture, "picture" | "thumbnail">[];
};

/** What a device keeps for one member between launches: a copy of what they see, and what they did
 *  that the household doesn't have yet. Writing never fails: a device that can't keep something works
 *  on without. */
export type Storage = {
  /** Everything kept. */
  load(): Promise<{ copy: CopyState | null; rows: KeptRow[] } & Unsent>;
  /** Takes over what tabs that have closed since didn't send. */
  adopt(): Promise<Unsent>;
  /** Keeps rows, and how far the copy has got with them from the cursor `from`, unless the copy is of
   *  another store by now. A row never replaces a newer one, and the copy never says it has rows it
   *  doesn't, whichever tabs share it. */
  keepCopy(copy: CopyState, from: number, rows: readonly KeptRow[]): void;
  /** Forgets the copy, and starts one of another store. */
  startCopy(generation: string): void;
  /** Keeps changes, each in place of the one with its id. */
  keepChanges(changes: readonly KeptChange[]): void;
  forgetChanges(changeIds: readonly string[]): void;
  keepPicture(picture: KeptPicture): void;
  readPicture(pictureId: string): Promise<KeptPicture | null>;
  forgetPicture(pictureId: string): void;
  /** Forgets the copy, and keeps what the household doesn't have, as when a session ends by itself. */
  forgetCopy(): Promise<void>;
  /** Forgets everything, as on signing out. */
  forgetAll(): Promise<void>;
  /** Lets go of what this launch uses, once all it wrote is kept. */
  close(): Promise<void>;
};

/** Keeps everything in memory, for a device that keeps nothing between launches, and for tests, in
 *  which it stands for the device's disk. */
export function memoryStorage(): Storage {
  let copy: CopyState | null = null;
  const rows = new Map<string, KeptRow>();
  const changes = new Map<string, KeptChange>();
  const pictures = new Map<string, KeptPicture>();
  return {
    async load() {
      return {
        copy,
        rows: [...rows.values()],
        changes: [...changes.values()].sort((a, b) => a.order - b.order),
        pictures: [...pictures.values()].map(({ pictureId, uploaded }) => ({
          pictureId,
          uploaded,
        })),
      };
    },
    adopt: async () => ({ changes: [], pictures: [] }),
    keepCopy(next, from, received) {
      if (copy?.generation !== next.generation) return;
      for (const row of received) {
        if ((rows.get(row.key)?.seq ?? -1) <= row.seq) rows.set(row.key, row);
      }
      if (reaches(copy, from, next)) copy = next;
    },
    startCopy(generation) {
      rows.clear();
      copy = emptyCopy(generation);
    },
    keepChanges(kept) {
      for (const change of kept) changes.set(change.changeId, change);
    },
    forgetChanges(changeIds) {
      for (const changeId of changeIds) changes.delete(changeId);
    },
    keepPicture(picture) {
      pictures.set(picture.pictureId, picture);
    },
    readPicture: async (pictureId) => pictures.get(pictureId) ?? null,
    forgetPicture(pictureId) {
      pictures.delete(pictureId);
    },
    async forgetCopy() {
      rows.clear();
      copy = null;
    },
    async forgetAll() {
      rows.clear();
      changes.clear();
      pictures.clear();
      copy = null;
    },
    close: async () => {},
  };
}
