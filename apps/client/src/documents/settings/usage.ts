import { limitsLiftAt } from "@foyer/shared/documents";

/** How much of one of the free plan's limits is used. */
export type Used = { used: number; limit: number };

/** The limits that start again every day, and the one that doesn't. */
export type Limit = "requests" | "liveUpdates" | "saves" | "reads" | "storage";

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

const closeFrom = 0.8;

const names: Record<Limit, string> = {
  requests: "Requests",
  liveUpdates: "Real-time updates",
  saves: "Saves",
  reads: "Reads",
  storage: "Storage",
};
const daily = ["requests", "liveUpdates", "saves", "reads"] as const;

function closestToday(usage: Usage | null, now: number): { limit: Limit; share: number } | null {
  if (!usage || usage.liftAt <= now) return null;
  const known = daily.flatMap((limit) => {
    const used = usage.limits[limit];
    return used ? [{ limit, share: shareOf(used) }] : [];
  });
  const closest = known.reduce<(typeof known)[number] | null>(
    (most, each) => (most && most.share >= each.share ? most : each),
    null,
  );
  const allKnown = known.length === daily.length;
  return closest && (allKnown || closest.share >= closeFrom) ? closest : null;
}

/** Today's syncing in one bar: the daily limit that's closest to its end, or not known when one
 *  that can't be read could be closer. `stopped` says the household has already said that a limit
 *  is reached. */
export function syncingToday(usage: Usage | null, stopped: boolean, now: number): ShownLimit {
  const share = stopped ? 1 : (closestToday(usage, now)?.share ?? null);
  return shown("Syncing today", share, percent(share));
}

/** The storage in one bar. */
export function storageUsed(usage: Usage | null): ShownLimit {
  const share = usage?.limits.storage ? shareOf(usage.limits.storage) : null;
  return shown(names.storage, share, percent(share));
}

/** Every limit, with how much of it is used. */
export function allLimits({ limits }: Usage): ShownLimit[] {
  return [...daily, "storage" as const].map((limit) => {
    const used = limits[limit];
    if (!used) return shown(names[limit], null, unknown);
    const amount = limit === "storage" ? bytes : count;
    return shown(names[limit], shareOf(used), `${amount(used.used)} of ${amount(used.limit)}`);
  });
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

/** What to say about the storage when it's nearly full or full, or null when it isn't. */
export function storageWords(usage: Usage | null): string | null {
  const used = usage?.limits.storage;
  if (!used || shareOf(used) < closeFrom) return null;
  return shareOf(used) < 1
    ? "The storage is nearly full. Once it is, pictures can’t be added. Everything else works."
    : "The storage is full. Pictures can’t be added. Everything else works.";
}

/** When the limits were read, and when the daily ones start again, in the device's own time. */
export function whenWords({ readAt, liftAt }: Usage): string {
  return `Read at ${clock(readAt)}, a few minutes behind. All but storage start again at ${clock(liftAt)}.`;
}

const unknown = "Not known here";

function shown(name: string, share: number | null, says: string): ShownLimit {
  return { name, says, share, close: share !== null && share >= closeFrom };
}

function shareOf({ used, limit }: Used): number {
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
