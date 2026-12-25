import { limitsLiftAt, pictureLimits } from "@foyer/shared";

/** How much of one of the free plan's limits is used. */
export type Used = { used: number; limit: number };

/** The limits of the free plan and of Foyer's own. `searchByMeaning` counts the last 24 hours,
 *  `storage` and its part for `pictures` count what's stored, and the rest start again every day. */
export type Limit =
  | "requests"
  | "liveUpdates"
  | "saves"
  | "reads"
  | "connections"
  | "picturesRead"
  | "searchByMeaning"
  | "storage"
  | "pictures";

/** How much of each limit is used, but for those that can't be read here, when that was read and
 *  when the daily ones start again, in milliseconds since 1970. */
export type Usage = {
  limits: { [Which in Limit]?: Used };
  readAt: number;
  liftAt: number;
};

/** One limit as Settings shows it: its name, what stands at the end of its line, and how full its
 *  bar is, from 0 to 1, or null when that isn't known. */
export type ShownLimit = { name: string; says: string; share: number | null; close: boolean };

/** One limit in the list of them all, with what to say under its bar, or null for nothing. */
export type ListedLimit = ShownLimit & { note: string | null };

const closeFrom = 0.8;

const names: Record<Limit, string> = {
  requests: "Requests",
  liveUpdates: "Real-time updates",
  saves: "Saves",
  reads: "Reads",
  connections: "Connected apps",
  picturesRead: "Words in pictures",
  searchByMeaning: "Search",
  storage: "Storage",
  pictures: "Pictures",
};
const daily: Limit[] = ["requests", "liveUpdates", "saves", "reads"];
const besideSyncing: Limit[] = ["connections", "picturesRead", "searchByMeaning"];
const lasting: Limit[] = ["storage", "pictures"];
const whatIsCounted: { [Which in Limit]?: string } = {
  picturesRead: " pictures",
  searchByMeaning: " in the last 24 hours",
};

type Closest = { limit: Limit; share: number };

function closestOf(among: Limit[], { limits }: Usage): Closest | null {
  const known = among.flatMap((limit) => {
    const share = shareOf(limit, limits);
    return share === null ? [] : [{ limit, share }];
  });
  const closest = known.reduce<Closest | null>(
    (most, each) => (most && most.share >= each.share ? most : each),
    null,
  );
  const allKnown = known.length === among.length;
  return closest && (allKnown || closest.share >= closeFrom) ? closest : null;
}

function closestToday(usage: Usage | null, now: number): Closest | null {
  return usage && usage.liftAt > now ? closestOf(daily, usage) : null;
}

/** Today's syncing in one bar: the daily limit that's closest to its end, or not known when one
 *  that can't be read could be closer. `stopped` says the household has already said that a limit
 *  is reached. */
export function syncingToday(usage: Usage | null, stopped: boolean, now: number): ShownLimit {
  const share = stopped ? 1 : (closestToday(usage, now)?.share ?? null);
  return shown("Syncing today", share, percent(share));
}

/** The storage in one bar: everything stored or the pictures alone, whichever is closer to its
 *  limit, or not known when one that can't be read could be closer. The pictures are full once the
 *  largest one wouldn't fit, since the household refuses it. */
export function storageUsed(usage: Usage | null): ShownLimit {
  const share = (usage && closestOf(lasting, usage)?.share) ?? null;
  return shown(names.storage, share, percent(share));
}

/** Every limit, with how much of it is used. Search says what happens at its end, once that's
 *  close, since nothing else in Settings does. */
export function allLimits({ limits }: Usage): ListedLimit[] {
  return [...daily, ...besideSyncing, ...lasting].map((limit) => {
    const used = limits[limit];
    if (!used) return { ...shown(names[limit], null, unknown), note: null };
    const amount = lasting.includes(limit) ? bytes : count;
    const says = `${amount(used.used)} of ${amount(used.limit)}${whatIsCounted[limit] ?? ""}`;
    const share = shareOf(limit, limits);
    const note = limit === "searchByMeaning" ? searchWords(share) : null;
    return { ...shown(names[limit], share, says), note };
  });
}

function searchWords(share: number | null): string | null {
  if (share === null || share < closeFrom) return null;
  const then = "Search finds only words until room comes back.";
  return share < 1
    ? `Close to its limit. If it’s reached, ${then}`
    : `Its limit is reached. ${then}`;
}

/** What to say about today's syncing when a daily limit is close or reached, or null when none
 *  is. */
export function syncingWords(usage: Usage | null, stopped: boolean, now: number): string | null {
  const until = clock(limitsLiftAt(now));
  const reached = `Today’s limit is reached. Changes wait on each device until ${until}.`;
  if (stopped) return reached;
  const closest = closestToday(usage, now);
  if (!closest || closest.share < closeFrom) return null;
  if (closest.limit === "liveUpdates") {
    const later = "words show once they’re written, not as they’re typed";
    return closest.share < 1
      ? `Close to today’s limit. If it’s reached, ${later}, until ${until}.`
      : `Today’s limit for real-time updates is reached. Until ${until}, ${later}.`;
  }
  if (closest.share >= 1) return reached;
  return `Close to today’s limit. If it’s reached, changes wait on each device until ${until}.`;
}

/** What to say about the storage when it or the pictures' part of it is nearly full or full, or
 *  null when neither is. */
export function storageWords(usage: Usage | null): string | null {
  const closest = usage && closestOf(lasting, usage);
  if (!closest || closest.share < closeFrom) return null;
  const isFull = closest.share >= 1;
  if (closest.limit === "storage") {
    return isFull
      ? "The storage is full. Nothing new can be saved."
      : "The storage is nearly full. Once it is, nothing new can be saved.";
  }
  const added = isFull
    ? "is full. Pictures can’t be added."
    : "is nearly full. Once it is, pictures can’t be added.";
  const rest = "Deleted ones give their room back after 30 days. Everything else works.";
  return `The storage for pictures ${added} ${rest}`;
}

/** When the limits were read, and when the daily ones start again, in the device's own time. */
export function whenWords({ readAt, liftAt }: Usage): string {
  return `Read at ${clock(readAt)}, a few minutes behind. All but search, storage and pictures start again at ${clock(liftAt)}.`;
}

const unknown = "Not known here";

function shown(name: string, share: number | null, says: string): ShownLimit {
  return { name, says, share, close: share !== null && share >= closeFrom };
}

const largestPicture = pictureLimits.picture.bytes + pictureLimits.thumbnail.bytes;

function fitsLargestPicture({ used, limit }: Used): boolean {
  return used + largestPicture <= limit;
}

function shareOf(which: Limit, limits: Usage["limits"]): number | null {
  const use = limits[which];
  if (!use) return null;
  if (which === "pictures" && !fitsLargestPicture(use)) return 1;
  const { used, limit } = use;
  return limit > 0 ? Math.min(1, Math.max(0, used / limit)) : 0;
}

function percent(share: number | null): string {
  return share === null ? unknown : `${Math.floor(share * 100)}%`;
}

function count(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function bytes(value: number): string {
  const [size, unit] = value >= 1e9 ? [1e9, "GB"] : value >= 1e6 ? [1e6, "MB"] : [1e3, "KB"];
  const amount = value / size;
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: amount < 10 ? 1 : 0 })} ${unit}`;
}

function clock(at: number): string {
  const moment = new Date(at);
  return `${moment.getHours()}:${String(moment.getMinutes()).padStart(2, "0")}`;
}
