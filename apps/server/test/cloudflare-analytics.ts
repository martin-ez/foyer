import { vi } from "vitest";
import { analyticsUrl } from "../src/usage";

/** The settings that let the backend read Cloudflare's analytics. */
export const analyticsSecrets = {
  CLOUDFLARE_ANALYTICS_TOKEN: "analytics-token",
  CLOUDFLARE_ACCOUNT_ID: "account",
};

const stored = (namespaceId: string, storedBytes: number, datetime: string) => ({
  max: { storedBytes },
  dimensions: { namespaceId, datetime },
});

/** What the account has used, as the analytics answer it. */
export const accountUse = {
  workers: [{ sum: { requests: 31_200 } }],
  objects: [{ sum: { requests: 1000 } }],
  rows: [{ sum: { rowsRead: 640_000, rowsWritten: 9400 } }],
  storage: [
    stored("household", 620_000_000, "2026-12-22T08:30:12Z"),
    stored("preview", 30_000_000, "2026-12-22T08:30:12Z"),
    stored("household", 600_000_000, "2026-12-22T08:00:00Z"),
  ],
  models: [{ sum: { totalNeurons: 1239.6 } }],
};

const usualAnswer = () => Response.json({ data: { viewer: { accounts: [accountUse] } } });

/** From when a query asks for a dataset's rows, in milliseconds since 1970. */
export type AskedSince = (dataset: string) => number;

/** Answers in place of Cloudflare's analytics, with an account that's used some of each limit unless
 *  it's given another answer. */
export function answerAnalytics(answer: (since: AskedSince) => Response = usualAnswer): void {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url !== analyticsUrl) return realFetch(input, init);
    const asked = await request.text();
    return refusalOf(asked) ?? answer((dataset) => sinceIn(asked, dataset));
  });
}

function sinceIn(request: string, dataset: string): number {
  const { query, variables } = JSON.parse(request);
  const [, name = ""] = new RegExp(`${dataset}\\([^)]*datetime_geq: \\$(\\w+)`).exec(query) ?? [];
  return Date.parse(variables[name]);
}

/** What Cloudflare's analytics answer a query that orders a dataset by a field it doesn't ask for,
 *  or null for any other: they refuse all of it. */
function refusalOf(request: string): Response | null {
  const { query } = JSON.parse(request) as { query: string };
  const ordered = query.matchAll(
    /orderBy: \[([a-z]+)_(?:ASC|DESC)\]\) \{[\s\S]*?dimensions \{([^}]*)\}/gi,
  );
  for (const [, field = "", dimensions = ""] of ordered) {
    if (dimensions.split(/\s+/).includes(field)) continue;
    const message = `cannot order by ${field}: it is neither aggregated, nor a dimension`;
    return Response.json({ data: null, errors: [{ message }] });
  }
  return null;
}
