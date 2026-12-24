import { create } from "@bufbuild/protobuf";
import { FinishSignInResponseSchema } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { beforeEach, describe, expect, it, vi } from "vitest";

const iPadOS = vi.hoisted(() => ({
  keychain: new Map<string, string>(),
  returned: { type: "cancel" } as { type: string; url?: string },
  opened: [] as string[],
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => iPadOS.keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => iPadOS.keychain.set(key, value),
  deleteItemAsync: async (key: string) => iPadOS.keychain.delete(key),
}));

vi.mock("expo-web-browser", () => ({
  openAuthSessionAsync: async (address: string) => {
    iPadOS.opened.push(address);
    return iPadOS.returned;
  },
}));

vi.mock("expo/fetch", () => ({ fetch: globalThis.fetch }));

const alex = { id: "alex", name: "Alex" };
let answer: () => Response;

beforeEach(() => {
  vi.stubGlobal("__DEV__", true);
  vi.stubGlobal("fetch", async () => answer());
  vi.resetModules();
  iPadOS.keychain.clear();
  iPadOS.opened = [];
  iPadOS.returned = { type: "cancel" };
  answer = () =>
    Response.json(create(FinishSignInResponseSchema, { token: "new-token", member: alex }));
});

const signingIn = () => import("../../../src/documents/signing-in");
const tokens = () => import("../../../src/session/session-token");

describe("signing in on the iPad", () => {
  it("opens Google's page and keeps the session's token", async () => {
    iPadOS.returned = { type: "success", url: "foyer://signed-in?code=once" };
    const { signInHere } = await signingIn();

    expect(await signInHere("/new")).toMatchObject({ status: "signed-in", member: alex });

    expect(iPadOS.opened).toEqual(["http://localhost:8787/auth/google?app=ipad"]);
    expect(await (await tokens()).readSessionToken()).toBe("new-token");
  });

  it("leaves someone who closes the page signed out, with nothing to explain", async () => {
    const { signInHere } = await signingIn();
    expect(await signInHere("/new")).toEqual({ status: "signed-out" });
  });

  it("says why it didn't work", async () => {
    iPadOS.returned = { type: "success", url: "foyer://signed-in?error=not-in-household" };
    const { signInHere } = await signingIn();
    const { signInProblem } = await import("../../../src/documents/sign-in-problem");

    expect(await signInHere("/new")).toEqual({
      status: "signed-out",
      problem: signInProblem("not-in-household"),
    });
  });

  it("works without Google in development builds alone", async () => {
    iPadOS.returned = { type: "success", url: "foyer://signed-in?code=once" };
    const { signInWithoutGoogle } = await signingIn();
    expect(await signInWithoutGoogle?.()).toMatchObject({ status: "signed-in" });
    expect(iPadOS.opened[0]).toMatch(/^http:\/\/localhost:8787\/auth\/dev\?.*app=ipad/);

    vi.resetModules();
    vi.stubGlobal("__DEV__", false);
    expect((await signingIn()).signInWithoutGoogle).toBeUndefined();
  });
});

describe("a session that ends on the iPad", () => {
  it("is over on the backend before its token is forgotten", async () => {
    const { endingSession } = await signingIn();
    const { keepSessionToken, readSessionToken } = await tokens();
    await keepSessionToken("old-token");

    let tokenAsItEnds: string | null = null;
    await endingSession(async () => {
      tokenAsItEnds = await readSessionToken();
    });

    expect(tokenAsItEnds).toBe("old-token");
    expect(await readSessionToken()).toBeNull();
  });

  it("leaves the token of someone who signed in meanwhile", async () => {
    const { endingSession } = await signingIn();
    const { keepSessionToken, readSessionToken } = await tokens();
    await keepSessionToken("old-token");

    await endingSession(() => keepSessionToken("new-token"));

    expect(await readSessionToken()).toBe("new-token");
  });
});
