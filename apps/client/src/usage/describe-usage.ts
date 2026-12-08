import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { GetUsageResponse, Usage } from "@foyer/shared/gen/foyer/usage/v1/usage_pb";
import { describeTime } from "../page/calendar-date";

/** One of the free plan's numbers, as the Usage panel says it. */
export type UsageNumber = {
  /** What's counted, such as "Requests". */
  label: string;
  /** How much is used against the limit, such as "1,234 of 100,000 today". */
  amount: string;
  /** The preview's part, such as "500 from the preview", or null when it used none. */
  fromPreview: string | null;
  /** The share of the limit used, from 0 to 1. */
  share: number;
  /** Whether the limit is reached, which stops Foyer until it starts again. */
  atLimit: boolean;
};

/** What the Usage panel says: each number the backend gave, which it couldn't give, and when the
 *  numbers were read and today's limits start again. */
export type UsageDescription = {
  numbers: UsageNumber[];
  /** A line naming the numbers the backend couldn't read, or null when it read them all. */
  missing: string | null;
  /** When the numbers were read and today's limits start again, in the device's own time. */
  when: string | null;
};

type Kind = "count" | "bytes";

const shown: {
  field: keyof GetUsageResponse & string;
  label: string;
  kind: Kind;
  today: boolean;
}[] = [
  { field: "requests", label: "Requests", kind: "count", today: true },
  { field: "realtimeUpdates", label: "Real-time updates", kind: "count", today: true },
  { field: "storage", label: "Storage", kind: "bytes", today: false },
  { field: "saves", label: "Saves", kind: "count", today: true },
  { field: "reads", label: "Reads", kind: "count", today: true },
];

/** Says the backend's answer about the free plan in plain words, in the device's language unless
 *  `locale` says otherwise, and its time zone. */
export function describeUsage(usage: GetUsageResponse, locale?: string): UsageDescription {
  const numbers: UsageNumber[] = [];
  const missing: string[] = [];
  for (const { field, label, kind, today } of shown) {
    const counted = usage[field] as Usage | undefined;
    if (!counted) {
      missing.push(label);
      continue;
    }
    const used = Number(counted.used);
    const limit = Number(counted.limit);
    const preview = Number(counted.fromPreview);
    const amount = `${amountOf(used, kind, locale)} of ${amountOf(limit, kind, locale)}`;
    numbers.push({
      label,
      amount: today ? `${amount} today` : `${amount} stored`,
      fromPreview: preview > 0 ? `${amountOf(preview, kind, locale)} from the preview` : null,
      share: limit > 0 ? Math.min(1, Math.max(0, used / limit)) : 0,
      atLimit: limit > 0 && used >= limit,
    });
  }
  return { numbers, missing: missingLine(missing), when: whenLine(usage, locale) };
}

function amountOf(value: number, kind: Kind, locale?: string): string {
  return kind === "bytes" ? describeBytes(value, locale) : describeCount(value, locale);
}

/** A count as people read it, such as "1,234". */
function describeCount(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

const byteUnits = [
  { unit: "GB", size: 1e9 },
  { unit: "MB", size: 1e6 },
  { unit: "KB", size: 1e3 },
];

/** A number of bytes as people read it, in the units the free plan's limits are given in, such as
 *  "352 KB" or "1.5 MB". */
function describeBytes(bytes: number, locale?: string): string {
  const fitting = byteUnits.find(({ size }) => bytes >= size);
  if (!fitting) return `${describeCount(bytes, locale)} bytes`;
  const amount = bytes / fitting.size;
  const digits = amount < 10 ? 1 : 0;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(amount)} ${fitting.unit}`;
}

function missingLine(labels: string[]): string | null {
  if (labels.length === 0) return null;
  const names = labels.map((label) => label.toLowerCase());
  const listed =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `The numbers for ${listed} aren't available here.`;
}

function whenLine(usage: GetUsageResponse, locale?: string): string | null {
  if (!usage.readAt || !usage.resetsAt) return null;
  const read = clockOf(timestampMs(usage.readAt), locale);
  const resets = clockOf(timestampMs(usage.resetsAt), locale);
  return `Read at ${read}, a few minutes behind. Today's limits start again at ${resets}.`;
}

function clockOf(at: number, locale?: string): string {
  const moment = new Date(at);
  return describeTime(moment.getHours() * 60 + moment.getMinutes(), locale);
}
