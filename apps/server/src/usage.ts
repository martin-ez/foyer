import { env } from "cloudflare:workers";

/** The free plan's limits Foyer can run into, each for the whole Cloudflare account. */
export const freePlanLimits = {
  /** Requests a day, counted apart for Workers and for Durable Objects, with this limit each. */
  requests: 100_000,
  /** Rows written in Durable Objects a day. */
  saves: 100_000,
  /** Rows read in Durable Objects a day. */
  reads: 5_000_000,
  /** Bytes stored in Durable Objects, in total: 5 GB. */
  storage: 5_000_000_000,
};

/** One of the account's numbers, with the part of it that came from the preview. */
export type AccountCount = { used: number; fromPreview: number };

/** The account's use of the free plan, as Cloudflare's analytics give it: requests, saves and
 *  reads today, by UTC, and storage in total. A number the analytics didn't give is left out. */
export type AccountUsage = {
  requests?: AccountCount;
  saves?: AccountCount;
  reads?: AccountCount;
  storage?: AccountCount;
};

/** Where the Worker asks Cloudflare's GraphQL Analytics API. */
export const analyticsUrl = "https://api.cloudflare.com/client/v4/graphql";

/** How far back a namespace's invocations from the preview mark it as the preview's: the longest
 *  span the analytics take in one query. */
const previewLookBack = 31 * 24 * 60 * 60 * 1000;

/** How far back storage is looked up: Cloudflare measures each namespace's every hour or two. */
const storageLookBack = 24 * 60 * 60 * 1000;

const query = `query FreePlanUsage($account: String!, $today: Time!, $storageSince: Time!, $previewSince: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workers: workersInvocationsAdaptive(limit: 10, filter: { datetime_geq: $today }) {
        sum { requests }
        dimensions { isPreview }
      }
      objects: durableObjectsInvocationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $today }) {
        sum { requests }
        dimensions { isPreview namespaceId }
      }
      previewObjects: durableObjectsInvocationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $previewSince, isPreview: 1 }) {
        dimensions { namespaceId }
      }
      rows: durableObjectsPeriodicGroups(limit: 10000, filter: { datetime_geq: $today }) {
        sum { rowsRead rowsWritten }
        dimensions { namespaceId }
      }
      storage: durableObjectsSqlStorageGroups(limit: 10000, filter: { datetime_geq: $storageSince }, orderBy: [datetime_DESC]) {
        max { storedBytes }
        dimensions { namespaceId }
      }
    }
  }
}`;

type Row = {
  sum?: Record<string, unknown>;
  max?: Record<string, unknown>;
  dimensions?: Record<string, unknown>;
};

/** Reads the account's use of the free plan from Cloudflare's analytics, in one call, with the
 *  `CLOUDFLARE_ANALYTICS_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. Without them, or when
 *  Cloudflare doesn't answer, it gives no numbers. */
export async function readAccountUsage(now: number): Promise<AccountUsage> {
  const { token, account } = analyticsSecrets();
  if (!token || !account) return {};
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const variables = {
    account,
    today: today.toISOString(),
    storageSince: new Date(now - storageLookBack).toISOString(),
    previewSince: new Date(now - previewLookBack).toISOString(),
  };
  let answer: unknown;
  try {
    const response = await fetch(analyticsUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) {
      console.error(`Cloudflare's analytics answered ${response.status}`);
      return {};
    }
    answer = await response.json();
  } catch (error) {
    console.error(`Reading Cloudflare's analytics failed: ${error}`);
    return {};
  }
  const errors = field(answer, "errors");
  if (Array.isArray(errors) && errors.length > 0) {
    console.error(`Cloudflare's analytics answered with errors: ${JSON.stringify(errors)}`);
  }
  const accounts = field(field(field(answer, "data"), "viewer"), "accounts");
  return usageFrom(Array.isArray(accounts) ? accounts[0] : undefined);
}

function usageFrom(datasets: unknown): AccountUsage {
  const workers = rowsOf(datasets, "workers");
  const objects = rowsOf(datasets, "objects");
  const rows = rowsOf(datasets, "rows");
  const storage = rowsOf(datasets, "storage");

  const previewNamespaces = new Set<unknown>(
    [
      ...(objects ?? []).filter((row) => row.dimensions?.isPreview === 1),
      ...(rowsOf(datasets, "previewObjects") ?? []),
    ]
      .map((row) => row.dimensions?.namespaceId)
      .filter((namespace) => typeof namespace === "string" && namespace !== ""),
  );
  const fromPreview = (row: Row) =>
    row.dimensions?.isPreview === 1 || previewNamespaces.has(row.dimensions?.namespaceId);

  const workerRequests = workers && countOf(workers, "sum", "requests", fromPreview);
  const objectRequests = objects && countOf(objects, "sum", "requests", fromPreview);
  return {
    ...(workerRequests &&
      objectRequests && {
        requests: objectRequests.used > workerRequests.used ? objectRequests : workerRequests,
      }),
    ...(rows && { saves: countOf(rows, "sum", "rowsWritten", fromPreview) }),
    ...(rows && { reads: countOf(rows, "sum", "rowsRead", fromPreview) }),
    ...(storage && { storage: countOf(latestOfEach(storage), "max", "storedBytes", fromPreview) }),
  };
}

/** The newest of each namespace's measurements, from measurements newest first. */
function latestOfEach(measurements: Row[]): Row[] {
  const seen = new Set<unknown>();
  return measurements.filter((row) => {
    const namespace = row.dimensions?.namespaceId;
    if (seen.has(namespace)) return false;
    seen.add(namespace);
    return true;
  });
}

function countOf(
  rows: Row[],
  group: "sum" | "max",
  name: string,
  fromPreview: (row: Row) => boolean,
): AccountCount {
  let used = 0;
  let preview = 0;
  for (const row of rows) {
    const value = row[group]?.[name];
    const count = typeof value === "number" && Number.isFinite(value) ? value : 0;
    used += count;
    if (fromPreview(row)) preview += count;
  }
  return { used, fromPreview: preview };
}

function rowsOf(datasets: unknown, alias: string): Row[] | null {
  const rows = field(datasets, alias);
  return Array.isArray(rows)
    ? rows.filter((row): row is Row => typeof row === "object" && row !== null)
    : null;
}

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

function analyticsSecrets(): { token: string; account: string } {
  const secrets = env as Partial<
    Record<"CLOUDFLARE_ANALYTICS_TOKEN" | "CLOUDFLARE_ACCOUNT_ID", string>
  >;
  return {
    token: secrets.CLOUDFLARE_ANALYTICS_TOKEN?.trim() ?? "",
    account: secrets.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "",
  };
}
