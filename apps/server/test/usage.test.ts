import { reset } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newId } from "@foyer/shared";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { type LimitUse, UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { accountUse, analyticsSecrets, answerAnalytics } from "./cloudflare-analytics";
import { jpeg, lineCreate } from "./device";
import { closeApps, OpenApp, signIn } from "./open-app";

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

function calls(token: string | null, settings: Record<string, string> = analyticsSecrets) {
  return createConnectTransport({
    baseUrl: "https://foyer.test",
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const request = new Request(input.toString(), { ...init, headers, redirect: "manual" });
      return withEnv({ ...env, ...settings }, () =>
        worker.fetch(request as Parameters<typeof worker.fetch>[0]),
      ) as Promise<Response>;
    },
  });
}

function getUsage(token: string | null, settings?: Record<string, string>) {
  return createClient(UsageService, calls(token, settings)).getUsage({});
}

const numbers = (use: LimitUse | undefined) => use && [use.used, use.limit];

describe("the free plan's usage", () => {
  it("is refused without a session", async () => {
    await expect(getUsage(null)).rejects.toMatchObject({ code: Code.Unauthenticated });
  });

  it("gives any member the whole account's numbers, and when the daily ones start again", async () => {
    const now = Date.UTC(2026, 11, 22, 8, 38);
    vi.useFakeTimers({ toFake: ["Date"], now });
    answerAnalytics();

    const usage = await getUsage((await signIn("housemate@example.com")).token);

    expect(numbers(usage.requests)).toEqual([31_200n, 100_000n]);
    expect(numbers(usage.saves)).toEqual([9400n, 100_000n]);
    expect(numbers(usage.reads)).toEqual([640_000n, 5_000_000n]);
    expect(numbers(usage.storage)).toEqual([650_000_000n, 5_000_000_000n]);
    expect(numbers(usage.searchByMeaning)).toEqual([1240n, 10_000n]);
    expect(usage.readAt && timestampMs(usage.readAt)).toBe(now);
    expect(usage.limitsLiftAt && timestampMs(usage.limitsLiftAt)).toBe(Date.UTC(2026, 11, 23));
  });

  it("counts the requests to stores when they're closer to their limit", async () => {
    const objects = [{ sum: { requests: 40_000 } }];
    answerAnalytics(() =>
      Response.json({ data: { viewer: { accounts: [{ ...accountUse, objects }] } } }),
    );

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect(numbers(usage.requests)).toEqual([40_000n, 100_000n]);
  });

  it("counts search by meaning over the last 24 hours, not since the day began", async () => {
    const minute = 60_000;
    const day = 24 * 60 * minute;
    const now = Date.UTC(2026, 11, 22, 8, 38);
    vi.useFakeTimers({ toFake: ["Date"], now });
    const taken = [
      { at: now - day - minute, units: 5000 },
      { at: now - day + minute, units: 900 },
      { at: now - minute, units: 340 },
    ];
    answerAnalytics((since) => {
      const counted = taken.filter(({ at }) => at >= since("aiInferenceAdaptiveGroups"));
      const models = counted.map(({ units }) => ({ sum: { totalNeurons: units } }));
      return Response.json({ data: { viewer: { accounts: [{ ...accountUse, models }] } } });
    });

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect(numbers(usage.searchByMeaning)).toEqual([1240n, 10_000n]);
  });

  it("leaves out only the numbers Cloudflare couldn't read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const data = { viewer: { accounts: [{ ...accountUse, rows: null }] } };
    answerAnalytics(() => Response.json({ data, errors: [{ message: "rows aren't available" }] }));

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect([usage.saves, usage.reads]).toEqual([undefined, undefined]);
    expect(numbers(usage.requests)).toEqual([31_200n, 100_000n]);
    expect(numbers(usage.storage)).toEqual([650_000_000n, 5_000_000_000n]);
  });

  it.each([
    ["refuses", () => new Response(null, { status: 403 })],
    [
      "can't be reached",
      () => {
        throw new TypeError("Network connection lost");
      },
    ],
  ])("gives only the household's own counts when Cloudflare %s", async (_, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answerAnalytics(answer);

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect(numbers(usage.liveUpdates)).toEqual([0n, 33_333n]);
    expect(numbers(usage.pictures)).toEqual([0n, 1_500_000_000n]);
    expect(numbers(usage.picturesRead)).toEqual([0n, 200n]);
    const { requests, saves, reads, storage, searchByMeaning } = usage;
    for (const left of [requests, saves, reads, storage, searchByMeaning]) {
      expect(left).toBeUndefined();
    }
  });

  it("gives what all the household's pictures take, against their own limit", async () => {
    const [alex, sam] = [await signIn("member@example.com"), await signIn("housemate@example.com")];
    const files = { picture: jpeg(1600, 1200, 400), thumbnail: jpeg(512, 384, 100) };
    for (const { token } of [alex, sam]) {
      await createClient(PictureService, calls(token)).upload({ pictureId: newId(), ...files });
    }

    const usage = await getUsage(sam.token, {});

    expect(numbers(usage.pictures)).toEqual([1000n, 1_500_000_000n]);
    expect(usage.storage).toBeUndefined();
  });

  it("gives the household's own count of live updates without the analytics' secrets", async () => {
    const [alex, sam] = [await signIn("member@example.com"), await signIn("housemate@example.com")];
    const [phone, laptop] = await Promise.all([OpenApp.open(alex), OpenApp.open(sam)]);
    const home = phone.makeSpace("Home");
    const milk = newId();
    phone.make(lineCreate(milk, home, "Milk"));
    await phone.sent();
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk"]));

    phone.write(milk).type("Milk, two", 9);
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk, two"]));

    const usage = await getUsage(alex.token, {});
    expect(usage.liveUpdates?.used).toBeGreaterThan(0n);
    expect(usage.requests).toBeUndefined();
  });
});
