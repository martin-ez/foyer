import { reset, runInDurableObject } from "cloudflare:test";
import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { App, CalendarService } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { type Household, theHousehold } from "../src/household";
import { householdNamed } from "../src/households";
import {
  backendUrl,
  cookieSetBy,
  cookiesSetBy,
  localBackendUrl,
  locationOf,
  requestBackend,
  requestBackendWith,
  sessionClient,
  sessionCookieSetBy,
} from "./backend";
import { Device, openConnection, signIn } from "./sync-device";

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  fakeGoogle.reset();
  await reset();
});

/** Signs in without Google as the web checks do, and returns the cookies the web app then sends. */
async function signInTo(household: string, email = "member@example.com"): Promise<string> {
  const returned = await requestBackend(
    `${localBackendUrl}/auth/dev?email=${email}&household=${household}`,
  );
  expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/`);
  return cookiesSetBy(returned)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

function sessionWith(cookies: string) {
  return sessionClient({ baseUrl: localBackendUrl }).getSession(
    {},
    { headers: { Cookie: cookies } },
  );
}

function emailsIn(household: DurableObjectStub<Household>): Promise<string[]> {
  return runInDurableObject(household, (_, { storage }) =>
    storage.sql
      .exec<{ email: string }>("SELECT email FROM members")
      .toArray()
      .map(({ email }) => email),
  );
}

describe("a household for each web check, on the local backend", () => {
  it("signs in to the household `household` names, which starts empty, and its cookie names it", async () => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&household=check-1`,
    );

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({
      value: "check-1",
      path: "/",
      "max-age": "7776000",
      httponly: true,
      samesite: "Lax",
    });
    expect(await emailsIn(householdNamed("check-1"))).toEqual(["member@example.com"]);
    expect(await emailsIn(theHousehold())).toEqual([]);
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
    expect(await emailsIn(householdNamed("check-1"))).toEqual([]);
  });

  it("signs in to the one household without `household`, removing the household's cookie", async () => {
    const returned = await requestBackend(`${localBackendUrl}/auth/dev?email=member@example.com`);

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({ value: "", "max-age": "0" });
    expect(await emailsIn(theHousehold())).toEqual(["member@example.com"]);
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

  it("shows on the fake Google Calendar's page only the calendars the household made", async () => {
    const cookies = await signInTo("calendar-check");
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
    await runInDurableObject(householdNamed("calendar-check"), (household) => household.alarm());

    const page = `${localBackendUrl}/auth/dev/google/calendar`;
    const itsPage = await (await requestBackend(page, { headers: { Cookie: cookies } })).text();
    const named = await (await requestBackend(`${page}?household=calendar-check`)).text();
    const theOnes = await (await requestBackend(page)).text();

    expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/`);
    expect(itsPage).toContain("Foyer · Personal (dev:member@example.com)");
    expect(named).toContain("Foyer · Personal (dev:member@example.com)");
    expect(theOnes).not.toContain("Foyer · Personal");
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
