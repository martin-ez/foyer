import { reset, runInDurableObject } from "cloudflare:test";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { a4Portrait, dayPageId, signedOutCloseCode } from "@foyer/shared";
import { App, CalendarService } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { householdNamed } from "../src/households";
import {
  backendUrl,
  captureClient,
  cookieSetBy,
  cookiesSetBy,
  localBackendUrl,
  locationOf,
  requestBackend,
  requestBackendWith,
  sessionClient,
  sessionCookieSetBy,
} from "./backend";
import { Device, openConnection, pageCreate, signIn, strokeAdd } from "./sync-device";

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  fakeGoogle.reset();
  await reset();
});

async function signInTo(household: string, email = "member@example.com"): Promise<string> {
  const returned = await requestBackend(
    `${localBackendUrl}/auth/dev?email=${email}&household=${household}`,
  );
  expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/`);
  return cookiesOf(returned);
}

const memberAccount = "dev:member@example.com";

/** Signs in to `household` and connects Google Calendar there at the fake Google, as its own
 *  account, then lets the household make its calendars. */
async function connectGoogleIn(
  household: string,
): Promise<{ cookies: string; returned: Response }> {
  const cookies = await signInTo(household);
  const calendars = createClient(
    CalendarService,
    createConnectTransport({
      baseUrl: localBackendUrl,
      fetch: (input, init) => requestBackend(input.toString(), init),
    }),
  );
  const { address } = await calendars.startConnecting(
    { app: App.WEB, timeZone: "Europe/Madrid" },
    { headers: { Cookie: cookies } },
  );
  const consent = await (await requestBackend(address, { headers: { Cookie: cookies } })).text();
  const [, choice = ""] = consent.match(/<a href="([^"]+)">Continue as /) ?? [];
  const returned = await requestBackend(choice.replaceAll("&amp;", "&"), {
    headers: { Cookie: cookies },
  });
  await runInDurableObject(householdNamed(household), (held) => held.alarm());
  return { cookies, returned };
}

function cookiesOf(response: Response): string {
  return cookiesSetBy(response)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

function sessionWith(cookies: string) {
  return sessionClient({ baseUrl: localBackendUrl }).getSession(
    {},
    { headers: { Cookie: cookies } },
  );
}

async function connectWith(cookies: string): Promise<Device> {
  const device = Device.from(
    await openConnection({ Cookie: cookies, Origin: localBackendUrl }, localBackendUrl),
  );
  devices.push(device);
  await device.welcome();
  return device;
}

async function connectWithToken(token: string): Promise<Device> {
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return device;
}

async function rowsSeenBy(device: Device) {
  return (await device.catchUp()).flatMap(({ rows }) => rows.map(({ row }) => row));
}

async function membersSeenBy(device: Device): Promise<string[]> {
  const rows = await rowsSeenBy(device);
  return rows.flatMap((row) => (row.case === "member" ? [row.value.name] : [])).sort();
}

const day = dayPageId("2026-12-10");

describe("a household for each web check, on the local backend", () => {
  it("signs in to the household `household` names, which starts empty, and its cookie names it", async () => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&household=check-1`,
    );

    const inTheOne = await signIn("housemate@example.com");

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({
      value: "check-1",
      path: "/",
      "max-age": "7776000",
      httponly: true,
      samesite: "Lax",
    });
    expect(await membersSeenBy(await connectWith(cookiesOf(returned)))).toEqual(["member"]);
    expect(await membersSeenBy(await connectWithToken(inTheOne.token))).toEqual(["housemate"]);
  });

  it("reaches only that household with the session's calls and sync connection", async () => {
    const first = await signInTo("check-1");
    const second = await signInTo("check-2");
    const firstSession = first.split("; ").find((cookie) => cookie.startsWith("foyer_session="));

    const inFirst = await sessionWith(first);
    const inSecond = await sessionWith(second);
    const device = Device.from(
      await openConnection({ Cookie: first, Origin: localBackendUrl }, localBackendUrl),
    );
    devices.push(device);

    expect(inFirst.member?.name).toBe("member");
    expect(inSecond.member?.id).not.toBe(inFirst.member?.id);
    expect((await device.next("welcome")).memberId).toBe(inFirst.member?.id);
    await expect(sessionWith(`${firstSession}; foyer_household=check-2`)).rejects.toMatchObject({
      rawMessage: "Nobody is signed in",
    });
    await expect(sessionWith(firstSession ?? "")).rejects.toMatchObject({
      rawMessage: "Nobody is signed in",
    });
  });

  it.each([
    ["an empty name", ""],
    ["a space", "check 1"],
    ["a slash", "../household"],
    ["an underscore", "check_1"],
    ["over 100 characters", "a".repeat(101)],
  ])("refuses a household's name with %s", async (_, name) => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&household=${encodeURIComponent(name)}`,
    );

    expect(returned.status).toBe(400);
    expect(await returned.text()).toBe("A household's name is letters, digits and hyphens.");
    expect(sessionCookieSetBy(returned)).toBeUndefined();
  });

  it("keeps the iPad app in the one household", async () => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&app=ipad&household=check-1`,
    );

    expect(returned.status).toBe(400);
    expect(await returned.text()).toBe("The iPad app signs in to the one household.");
  });

  it("signs in to the one household without `household`, removing the household's cookie", async () => {
    const returned = await requestBackend(`${localBackendUrl}/auth/dev?email=member@example.com`);

    const inTheOne = await signIn("housemate@example.com");

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({ value: "", "max-age": "0" });
    expect(await membersSeenBy(await connectWithToken(inTheOne.token))).toEqual([
      "housemate",
      "member",
    ]);
    expect((await sessionWith(cookiesOf(returned))).member?.name).toBe("member");
  });

  it("signs out of the household the session is in", async () => {
    const cookies = await signInTo("check-1");

    await sessionClient({ baseUrl: localBackendUrl }).signOut({}, { headers: { Cookie: cookies } });

    await expect(sessionWith(cookies)).rejects.toMatchObject({ rawMessage: "Nobody is signed in" });
  });

  it("captures with a key made in the household into that household", async () => {
    const cookies = await signInTo("capture-check");
    const capture = captureClient({ baseUrl: localBackendUrl });
    const { key } = await capture.makeKey({}, { headers: { Cookie: cookies } });

    await capture.capture(
      { title: "Buy milk" },
      { headers: { Authorization: `Bearer ${key}`, Cookie: cookies } },
    );

    const items = (await rowsSeenBy(await connectWith(cookies))).flatMap((row) =>
      row.case === "item" ? [row.value.title] : [],
    );
    expect(items).toEqual(["Buy milk"]);
  });

  it("finds and removes the capture key in the household the session is in", async () => {
    const cookies = await signInTo("capture-check");
    const capture = captureClient({ baseUrl: localBackendUrl });
    const withCookies = { headers: { Cookie: cookies } };
    const { key } = await capture.makeKey({}, withCookies);

    const made = await capture.getKey({}, withCookies);
    await capture.removeKey({}, withCookies);
    const removed = await capture.getKey({}, withCookies);
    const captured = capture.capture(
      { title: "Buy milk" },
      { headers: { Authorization: `Bearer ${key}`, Cookie: cookies } },
    );

    expect(made.exists).toBe(true);
    expect(removed.exists).toBe(false);
    await expect(captured).rejects.toMatchObject({ code: Code.Unauthenticated });
  });

  it("takes a member off the allowlist of the household `household` names only", async () => {
    const leaving = await signInTo("leaving-check");
    const staying = await signInTo("staying-check");

    const removed = await requestBackend(
      `${localBackendUrl}/auth/dev/remove-from-allowlist?email=member@example.com&household=leaving-check`,
      { method: "POST" },
    );

    expect(removed.status).toBe(204);
    await expect(sessionWith(leaving)).rejects.toMatchObject({ rawMessage: "Nobody is signed in" });
    expect((await sessionWith(staying)).member?.name).toBe("member");
  });

  it("takes a member offline in the household `household` names only", async () => {
    const offline = await connectWith(await signInTo("offline-check"));
    const online = await connectWith(await signInTo("online-check"));

    const taken = await requestBackend(
      `${localBackendUrl}/auth/dev/take-offline?email=member@example.com&seconds=30&household=offline-check`,
      { method: "POST" },
    );

    expect(taken.status).toBe(204);
    expect((await offline.closed).code).not.toBe(signedOutCloseCode);
    expect(await online.pull(0)).toBeDefined();
  });

  it("records the ink of the household `household` or its cookie names", async () => {
    const cookies = await signInTo("ink-check");
    const device = await connectWith(cookies);
    await device.push(
      pageCreate({ pageId: day, kind: PageKind.DAY, ...a4Portrait }),
      strokeAdd({ pageId: day }),
    );

    const strokes = `${localBackendUrl}/auth/dev/strokes`;
    const named = await requestBackend(`${strokes}?household=ink-check`);
    const byCookie = await requestBackend(strokes, { headers: { Cookie: cookies } });
    const inTheOne = await requestBackend(strokes);

    expect((await named.json<{ pageId: string }>()).pageId).toBe(day);
    expect((await byCookie.json<{ pageId: string }>()).pageId).toBe(day);
    expect(inTheOne.status).toBe(404);
  });

  it("shows on the fake Google Calendar's page only the calendars the household made", async () => {
    const { cookies, returned } = await connectGoogleIn("calendar-check");

    const page = `${localBackendUrl}/auth/dev/google/calendar`;
    const itsPage = await (await requestBackend(page, { headers: { Cookie: cookies } })).text();
    const named = await (await requestBackend(`${page}?household=calendar-check`)).text();
    const theOnes = await (await requestBackend(page)).text();

    expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/`);
    expect(itsPage).toContain("Foyer · Personal (dev:member@example.com)");
    expect(named).toContain("Foyer · Personal (dev:member@example.com)");
    expect(theOnes).not.toContain("Foyer · Personal");
  });

  it("stops accepting an account's access only in the household whose fake Google page asks", async () => {
    await connectGoogleIn("revoking-check");
    await connectGoogleIn("keeping-check");

    await requestBackend(`${localBackendUrl}/auth/dev/google/calendar?household=revoking-check`, {
      method: "POST",
      body: new URLSearchParams({ action: "stop-accepting-access", account: memberAccount }),
    });

    expect(fakeGoogle.hasAccess(memberAccount, "revoking-check")).toBe(false);
    expect(fakeGoogle.hasAccess(memberAccount, "keeping-check")).toBe(true);
  });
});

describe("a household's cookie, which is ignored", () => {
  it("without DEV_SIGN_IN set to 1, as on a deployed backend", async () => {
    const { token } = await signIn("member@example.com");
    const cookies = `foyer_session=${token}; foyer_household=check-1`;

    const withoutDevSignIn = { baseUrl: localBackendUrl, settings: { DEV_SIGN_IN: undefined } };
    const session = await sessionClient(withoutDevSignIn).getSession(
      {},
      { headers: { Cookie: cookies } },
    );
    const signingIn = await requestBackendWith(
      { DEV_SIGN_IN: undefined },
      `${localBackendUrl}/auth/dev?email=member@example.com&household=check-1`,
    );

    expect(session.member?.name).toBe("member");
    expect(signingIn.status).toBe(404);
  });

  it("on a backend reached from another computer", async () => {
    const { token } = await signIn("member@example.com");

    const session = await sessionClient({ baseUrl: backendUrl }).getSession(
      {},
      { headers: { Cookie: `foyer_session=${token}; foyer_household=check-1` } },
    );

    expect(session.member?.name).toBe("member");
  });
});
