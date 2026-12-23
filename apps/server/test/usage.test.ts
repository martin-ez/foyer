import { reset } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { UsageService } from "@foyer/shared/gen/foyer/usage/v1/usage_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { analyticsUrl } from "../src/usage";
import { backendUrl } from "./backend";
import { refusalOf } from "./cloudflare-analytics";
import { Device, idOf, itemCreate, signIn, spaceCreate } from "./sync-device";

const analytics = analyticsUrl;
const secrets = {
  CLOUDFLARE_ANALYTICS_TOKEN: "analytics-token",
  CLOUDFLARE_ACCOUNT_ID: "account-id",
};

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

function getUsage(token: string | null, settings: Record<string, string> = {}) {
  const client = createClient(
    UsageService,
    createConnectTransport({
      baseUrl: backendUrl,
      fetch: (input, init) =>
        withEnv({ ...env, ...settings }, () =>
          worker.fetch(
            new Request(input.toString(), { ...init, redirect: "manual" }) as Parameters<
              typeof worker.fetch
            >[0],
          ),
        ) as Promise<Response>,
    }),
  );
  return client.getUsage({}, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
}

function cloudflareAnswers(answer: unknown, status = 200) {
  const realFetch = globalThis.fetch;
  const requests: { authorization: string | null; body: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url !== analytics) return realFetch(input, init);
    const body = await request.text();
    requests.push({ authorization: request.headers.get("Authorization"), body });
    return refusalOf(body) ?? Response.json(answer, { status });
  });
  return requests;
}

function datasets(account: Record<string, unknown>) {
  return { data: { viewer: { accounts: [account] } }, errors: null };
}

const theAccount = {
  workers: [
    { sum: { requests: 1200 }, dimensions: { isPreview: 0 } },
    { sum: { requests: 300 }, dimensions: { isPreview: 1 } },
  ],
  objects: [
    { sum: { requests: 4000 }, dimensions: { isPreview: 0, namespaceId: "household" } },
    { sum: { requests: 500 }, dimensions: { isPreview: 1, namespaceId: "preview" } },
  ],
  previewObjects: [
    { dimensions: { namespaceId: "preview" } },
    { dimensions: { namespaceId: "earlier-preview" } },
  ],
  rows: [
    { sum: { rowsRead: 20_000, rowsWritten: 3000 }, dimensions: { namespaceId: "household" } },
    { sum: { rowsRead: 7000, rowsWritten: 900 }, dimensions: { namespaceId: "preview" } },
  ],
  storage: [
    {
      max: { storedBytes: 352_256 },
      dimensions: { namespaceId: "household", datetime: "2026-12-08T17:17:16Z" },
    },
    {
      max: { storedBytes: 40_960 },
      dimensions: { namespaceId: "preview", datetime: "2026-12-08T17:17:16Z" },
    },
    {
      max: { storedBytes: 300_000 },
      dimensions: { namespaceId: "household", datetime: "2026-12-08T17:00:41Z" },
    },
    {
      max: { storedBytes: 8192 },
      dimensions: { namespaceId: "earlier-preview", datetime: "2026-12-08T09:12:03Z" },
    },
  ],
};

function numbers(usage: { used: bigint; fromPreview: bigint; limit: bigint } | undefined) {
  return usage && { used: usage.used, fromPreview: usage.fromPreview, limit: usage.limit };
}

async function member(): Promise<string> {
  return (await signIn("member@example.com")).token;
}

describe("the free plan's usage", () => {
  it("is refused without a session", async () => {
    const refused = await getUsage(null).catch((error) => ConnectError.from(error));

    expect(refused).toBeInstanceOf(ConnectError);
    expect((refused as ConnectError).code).toBe(Code.Unauthenticated);
  });

  it("gives only the real-time updates without the secrets, and asks Cloudflare nothing", async () => {
    const asked = cloudflareAnswers(datasets(theAccount));

    const usage = await getUsage(await member());

    expect(asked).toEqual([]);
    expect(numbers(usage.realtimeUpdates)).toEqual({ used: 0n, fromPreview: 0n, limit: 33_333n });
    expect(usage.requests).toBeUndefined();
    expect(usage.storage).toBeUndefined();
    expect(usage.saves).toBeUndefined();
    expect(usage.reads).toBeUndefined();
  });

  it("counts the positions devices sent on the live lane today", async () => {
    const token = await member();
    const alexs = await connected(token);
    const sams = await connected((await signIn("housemate@example.com")).token);
    const page = await sharedTaskPage(alexs);
    alexs.enter(page);
    await alexs.next("here");
    sams.enter(page);
    await sams.next("here");
    await alexs.next("here");

    sams.point(10, 20);
    await alexs.next("pointed");
    sams.point(30, 40);
    await alexs.next("pointed");

    expect((await getUsage(token)).realtimeUpdates?.used).toBe(2n);
  });

  it("gives the account's numbers from Cloudflare's analytics, with the preview's part", async () => {
    const now = Date.UTC(2026, 11, 8, 17, 30);
    vi.useFakeTimers({ toFake: ["Date"], now });
    const asked = cloudflareAnswers(datasets(theAccount));

    const usage = await getUsage(await member(), secrets);

    expect(numbers(usage.requests)).toEqual({ used: 4500n, fromPreview: 500n, limit: 100_000n });
    expect(numbers(usage.saves)).toEqual({ used: 3900n, fromPreview: 900n, limit: 100_000n });
    expect(numbers(usage.reads)).toEqual({ used: 27_000n, fromPreview: 7000n, limit: 5_000_000n });
    expect(numbers(usage.storage)).toEqual({
      used: 401_408n,
      fromPreview: 49_152n,
      limit: 5_000_000_000n,
    });
    expect(usage.readAt && timestampMs(usage.readAt)).toBe(now);
    expect(usage.resetsAt && timestampMs(usage.resetsAt)).toBe(Date.UTC(2026, 11, 9));
    expect(asked).toHaveLength(1);
    expect(asked[0]?.authorization).toBe("Bearer analytics-token");
    expect(asked[0]?.body).toContain('"account-id"');
    expect(asked[0]?.body).toContain('"2026-12-08T00:00:00.000Z"');
  });

  it("gives the Worker's requests when they're closer to their limit", async () => {
    cloudflareAnswers(
      datasets({
        ...theAccount,
        workers: [{ sum: { requests: 9000 }, dimensions: { isPreview: 1 } }],
      }),
    );

    const usage = await getUsage(await member(), secrets);

    expect(numbers(usage.requests)).toEqual({ used: 9000n, fromPreview: 9000n, limit: 100_000n });
  });

  it("leaves out the numbers of a dataset Cloudflare couldn't read", async () => {
    cloudflareAnswers({
      data: { viewer: { accounts: [{ ...theAccount, rows: null }] } },
      errors: [{ message: "rows aren't available", path: ["viewer", "accounts", 0, "rows"] }],
    });

    const usage = await getUsage(await member(), secrets);

    expect(usage.saves).toBeUndefined();
    expect(usage.reads).toBeUndefined();
    expect(usage.requests?.used).toBe(4500n);
    expect(usage.storage?.used).toBe(401_408n);
  });

  it("gives only the real-time updates when Cloudflare can't be reached", async () => {
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (new Request(input, init).url === analytics)
        throw new TypeError("Network connection lost");
      return realFetch(input, init);
    });

    const usage = await getUsage(await member(), secrets);

    expect(usage.realtimeUpdates?.used).toBe(0n);
    expect(usage.requests).toBeUndefined();
    expect(usage.storage).toBeUndefined();
  });

  it("gives only the real-time updates when Cloudflare refuses", async () => {
    cloudflareAnswers({ errors: [{ message: "not authorized" }] }, 403);

    const usage = await getUsage(await member(), secrets);

    expect(usage.realtimeUpdates?.used).toBe(0n);
    expect(usage.requests).toBeUndefined();
    expect(usage.storage).toBeUndefined();
    expect(usage.saves).toBeUndefined();
    expect(usage.reads).toBeUndefined();
  });
});

async function connected(token: string): Promise<Device> {
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return device;
}

async function sharedTaskPage(device: Device): Promise<string> {
  const space = spaceCreate({ name: "Home", kind: SpaceKind.SHARED });
  await device.push(space);
  const task = itemCreate({ spaceId: idOf(space) });
  await device.push(task);
  return `item:${idOf(task)}`;
}
