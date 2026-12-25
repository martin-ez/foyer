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
  /** Units of Workers AI, which search by meaning runs on, in the last 24 hours. */
  searchByMeaning: 10_000,
};

/** The account's use of the free plan, as Cloudflare's analytics give it: requests, saves and
 *  reads today, by UTC, storage in total, and search by meaning in the last 24 hours. A number the
 *  analytics didn't give is left out. */
export type AccountUsage = {
  requests?: number;
  saves?: number;
  reads?: number;
  storage?: number;
  searchByMeaning?: number;
};

/** Where the Worker asks Cloudflare's GraphQL Analytics API. */
export const analyticsUrl = "https://api.cloudflare.com/client/v4/graphql";

const oneDay = 24 * 60 * 60 * 1000;

const query = `query FreePlanUsage($account: String!, $today: Time!, $dayAgo: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workers: workersInvocationsAdaptive(limit: 10, filter: { datetime_geq: $today }) {
        sum { requests }
      }
      objects: durableObjectsInvocationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $today }) {
        sum { requests }
      }
      rows: durableObjectsPeriodicGroups(limit: 10000, filter: { datetime_geq: $today }) {
        sum { rowsRead rowsWritten }
      }
      storage: durableObjectsSqlStorageGroups(limit: 10000, filter: { datetime_geq: $dayAgo }, orderBy: [datetime_DESC]) {
        max { storedBytes }
        dimensions { namespaceId datetime }
      }
      models: aiInferenceAdaptiveGroups(limit: 10000, filter: { datetime_geq: $dayAgo }) {
        sum { totalNeurons }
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
    dayAgo: new Date(now - oneDay).toISOString(),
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
  const models = rowsOf(datasets, "models");

  return {
    ...(workers &&
      objects && {
        requests: Math.max(sumOf(workers, "sum", "requests"), sumOf(objects, "sum", "requests")),
      }),
    ...(rows && { saves: sumOf(rows, "sum", "rowsWritten") }),
    ...(rows && { reads: sumOf(rows, "sum", "rowsRead") }),
    ...(storage && { storage: sumOf(latestOfEach(storage), "max", "storedBytes") }),
    ...(models && { searchByMeaning: sumOf(models, "sum", "totalNeurons") }),
  };
}

function latestOfEach(measurements: Row[]): Row[] {
  const seen = new Set<unknown>();
  return measurements.filter((row) => {
    const namespace = row.dimensions?.namespaceId;
    if (seen.has(namespace)) return false;
    seen.add(namespace);
    return true;
  });
}

function sumOf(rows: Row[], group: "sum" | "max", name: string): number {
  return rows.reduce((sum, row) => {
    const value = row[group]?.[name];
    return sum + (typeof value === "number" && Number.isFinite(value) ? value : 0);
  }, 0);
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
