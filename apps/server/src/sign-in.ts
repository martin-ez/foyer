import { env } from "cloudflare:workers";
import { finishConnecting, isConnecting } from "./connecting";
import {
  cookie,
  householdCookie,
  readCookie,
  removedHouseholdCookie,
  sessionCookie,
} from "./cookies";
import { fakeCalendarPage, fakeConsentPage } from "./fake-google";
import {
  googleCallbackPath as callbackPath,
  googleAccountFor,
  googleClient,
  googleSignInAddress,
} from "./google";
import { type Member, theHousehold } from "./household";
import {
  householdNamed,
  householdNameOf,
  householdOf,
  isHouseholdName,
  theHouseholdName,
} from "./households";
import { isLocalAddress } from "./local";
import { newSecret, sha256, toBase64Url } from "./secrets";

type App = "web" | "ipad";

type SignInError = "not-in-household" | "failed";

const startedSignInCookieName = "foyer_sign_in";
const startedSignInLifetimeSeconds = 10 * 60;

const longestPageAddress = 1000;

type Opener = { app: App; page: string };

type StartedSignIn = { state?: string; codeVerifier?: string; opener: Opener };

/** Answers the browser navigations under `/auth/` that sign people in, with Google or, locally,
 *  without it. They return to the web app with a session cookie, at the page `?return=` names, or,
 *  with `?app=ipad`, to `foyer://signed-in` with a one-time code, or with why they weren't let in. */
export async function handleSignIn(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const local = url.pathname === "/auth/dev" || url.pathname.startsWith("/auth/dev/");
  if (local && !isDevelopment(url)) return new Response(null, { status: 404 });
  if (url.pathname === "/auth/dev/google/calendar") {
    return inLocalHousehold(request, url, (name) => fakeCalendarPage(request, name));
  }
  if (url.pathname === "/auth/dev/remove-from-allowlist") return removeFromAllowlist(request, url);
  if (url.pathname === "/auth/dev/take-offline") return takeOffline(request, url);
  if (url.pathname === "/auth/dev/end-sessions") return endSessions(request, url);
  if (request.method !== "GET") return new Response(null, { status: 405 });
  switch (url.pathname) {
    case "/auth/google":
      return startGoogleSignIn(url);
    case callbackPath:
      return finishGoogleSignIn(request, url);
    case "/auth/dev":
      return signInWithoutGoogle(request, url);
    case "/auth/dev/google":
      return inLocalHousehold(request, url, (name) => fakeConsentPage(url, name));
    case "/auth/dev/strokes":
      return inLocalHousehold(request, url, (name) => strokesToRecord(url, name));
    default:
      return new Response(null, { status: 404 });
  }
}

async function startGoogleSignIn(url: URL): Promise<Response> {
  const opener = openerIn(url);
  const client = googleClient();
  if (!client) return returnToApp(opener, { error: "failed" });

  const state = newSecret();
  const codeVerifier = newSecret();
  const address = googleSignInAddress(client, {
    redirectUri: callbackAddress(url),
    state,
    codeChallenge: toBase64Url(await sha256(codeVerifier)),
  });
  return redirect(address, [startedSignInCookie(url, { state, codeVerifier, opener })]);
}

async function finishGoogleSignIn(request: Request, url: URL): Promise<Response> {
  if (isConnecting(url)) return finishConnecting(url, householdOf(request.headers, url));
  const { state, codeVerifier, opener } = startedSignIn(request, url);
  const done = cookie(startedSignInCookieName, "", { path: callbackPath, maxAge: 0, url });

  if (url.searchParams.get("error") === "access_denied") {
    return returnToApp(opener, {}, [done]);
  }
  const code = url.searchParams.get("code");
  const client = googleClient();
  if (!client || !code || !state || !codeVerifier || url.searchParams.get("state") !== state) {
    return returnToApp(opener, { error: "failed" }, [done]);
  }

  try {
    const account = await googleAccountFor(client, {
      code,
      codeVerifier,
      redirectUri: callbackAddress(url),
    });
    const languages = request.headers.get("Accept-Language");
    const member = account.emailVerified ? await theHousehold().join(account, languages) : null;
    return await signIn(url, opener, member, { cookies: [done] });
  } catch (error) {
    console.error(`Signing in with Google failed: ${error}`);
    return returnToApp(opener, { error: "failed" }, [done]);
  }
}

async function signInWithoutGoogle(request: Request, url: URL): Promise<Response> {
  const named = url.searchParams.get("household");
  if (named !== null && !isHouseholdName(named)) return notAHouseholdName();
  const opener = openerIn(url);
  if (named !== null && opener.app === "ipad") {
    return new Response("The iPad app signs in to the one household.", { status: 400 });
  }
  const household = named ?? theHouseholdName;
  const email = url.searchParams.get("email") ?? "";
  const languages = request.headers.get("Accept-Language");
  const member = await householdNamed(household).joinWithoutGoogle(email, languages);
  return signIn(url, opener, member, { household });
}

async function strokesToRecord(url: URL, household: string): Promise<Response> {
  const found = await householdNamed(household).strokesToRecord(url.searchParams.get("page"));
  if (!found) return new Response("There's no ink on that page.", { status: 404 });
  return Response.json(found, { headers: { "Cache-Control": "no-store" } });
}

async function removeFromAllowlist(request: Request, url: URL): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  return inLocalHousehold(request, url, async (household) => {
    const email = url.searchParams.get("email") ?? "";
    await householdNamed(household).removeFromAllowlistLocally(email);
    return new Response(null, { status: 204 });
  });
}

async function takeOffline(request: Request, url: URL): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const seconds = Number(url.searchParams.get("seconds") || Number.NaN);
  const email = url.searchParams.get("email") ?? "";
  if (!email || !Number.isFinite(seconds) || seconds < 0) {
    return new Response("Give an email and a number of seconds.", { status: 400 });
  }
  return inLocalHousehold(request, url, async (household) => {
    await householdNamed(household).takeOfflineLocally(email, seconds);
    return new Response(null, { status: 204 });
  });
}

async function endSessions(request: Request, url: URL): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const email = url.searchParams.get("email") ?? "";
  if (!email) return new Response("Give an email.", { status: 400 });
  return inLocalHousehold(request, url, async (household) => {
    await householdNamed(household).endSessionsLocally(email);
    return new Response(null, { status: 204 });
  });
}

function inLocalHousehold(
  request: Request,
  url: URL,
  answer: (household: string) => Response | Promise<Response>,
): Response | Promise<Response> {
  const named = url.searchParams.get("household");
  if (named === null) return answer(householdNameOf(request.headers, url));
  return isHouseholdName(named) ? answer(named) : notAHouseholdName();
}

function notAHouseholdName(): Response {
  return new Response("A household's name is letters, digits and hyphens.", { status: 400 });
}

async function signIn(
  url: URL,
  opener: Opener,
  member: Member | null,
  { household = theHouseholdName, cookies = [] }: { household?: string; cookies?: string[] } = {},
): Promise<Response> {
  if (!member) return returnToApp(opener, { error: "not-in-household" }, cookies);
  if (opener.app === "ipad") {
    const code = await householdNamed(household).issueSignInCode(member.id);
    return returnToApp(opener, { code }, cookies);
  }
  const token = await householdNamed(household).startSession(member.id);
  const named = isDevelopment(url)
    ? [
        household === theHouseholdName
          ? removedHouseholdCookie(url)
          : householdCookie(household, url),
      ]
    : [];
  return returnToApp(opener, {}, [...cookies, sessionCookie(token, url), ...named]);
}

function returnToApp(
  { app, page }: Opener,
  result: { code?: string; error?: SignInError },
  cookies: string[] = [],
): Response {
  const address = new URL(app === "ipad" ? "foyer://signed-in" : page);
  if (result.code) address.searchParams.set("code", result.code);
  if (result.error) {
    address.searchParams.set(app === "ipad" ? "error" : "sign-in-error", result.error);
  }
  return redirect(address.toString(), cookies);
}

function redirect(address: string, cookies: string[]): Response {
  const headers = new Headers({ Location: address, "Cache-Control": "no-store" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
}

function startedSignInCookie(
  url: URL,
  { state, codeVerifier, opener }: Required<StartedSignIn>,
): string {
  return cookie(
    startedSignInCookieName,
    [state, codeVerifier, opener.app, encodeURIComponent(opener.page)].join("."),
    { path: callbackPath, maxAge: startedSignInLifetimeSeconds, url },
  );
}

function startedSignIn(request: Request, url: URL): StartedSignIn {
  const [state, codeVerifier, app, ...page] =
    readCookie(request.headers, startedSignInCookieName)?.split(".") ?? [];
  const opener = openerNamed(app, decodeURIComponent(page.join(".")), url);
  return { state, codeVerifier, opener };
}

function isDevelopment(url: URL): boolean {
  return env.DEV_SIGN_IN === "1" && isLocalAddress(url);
}

function openerIn(url: URL): Opener {
  return openerNamed(url.searchParams.get("app"), url.searchParams.get("return"), url);
}

function openerNamed(app: string | null | undefined, page: string | null, url: URL): Opener {
  return { app: app === "ipad" ? "ipad" : "web", page: pageOnThisSite(page ?? "", url) };
}

function pageOnThisSite(address: string, { origin }: URL): string {
  const page = URL.canParse(address, origin) ? new URL(address, origin) : null;
  return page?.origin === origin && page.href.length <= longestPageAddress
    ? page.href
    : `${origin}/`;
}

function callbackAddress(url: URL): string {
  return `${url.origin}${callbackPath}`;
}
