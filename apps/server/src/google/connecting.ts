import { fakeGoogle } from "../fake-google";
import {
  calendarClient,
  calendarScope,
  connectingAddress,
  otherCalendarsScopes,
} from "../google-calendar";
import { type GoogleClient, googleCallbackPath } from "../google-client";
import { householdNameOf, householdOf } from "../households";
import { isLocalAddress, isLocalBackend } from "../local";
import { newSecret, sha256, toBase64Url } from "../secrets";
import type { Connected } from "./access";

/** The app a person connects Google Calendar from, which they return to. */
export type ConnectingApp = "web" | "ipad";

/** Why a backend can't connect anyone to Google: it holds a copy, or Google isn't set up on it. */
export const cannotConnect = {
  copy: "This preview holds a copy of the household's data, so it doesn't connect to Google.",
  notSetUp: "Google isn't set up on this backend, so Google Calendar can't be turned on.",
};

const statePrefix = "foyer-calendar.";
const allScopes = ["openid", calendarScope, ...otherCalendarsScopes].join(" ");
const lifetime = 10 * 60 * 1000;
const keyLabel = "Foyer: connecting a Foyer calendar";
const connectingPath = "/auth/dev/connect-google-calendar";

type Connecting = { memberId: string; app: ConnectingApp; timeZone: string; expiresAt: number };

/** The address that asks Google for access to a calendar Foyer makes, and to read the member's
 *  other ones, returning to `app`, or null when Google isn't set up. Who's connecting travels in its
 *  signed `state`, valid 10 minutes, as the iPad's sign-in sheet has no session. */
export async function startConnecting(
  url: URL,
  accountHint: string,
  from: Omit<Connecting, "expiresAt">,
): Promise<string | null> {
  const client = calendarClient();
  if (!client) return null;
  const connecting = { ...from, expiresAt: Date.now() + lifetime, nonce: newSecret() };
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify(connecting)));
  const key = await signingKey(client);
  return connectingAddress(client, {
    origin: url.origin,
    redirectUri: `${url.origin}${googleCallbackPath}`,
    state: `${statePrefix}${payload}.${await sign(key, payload)}`,
    codeChallenge: toBase64Url(await sha256(await verifierFor(key, payload))),
    accountHint,
    otherCalendars: true,
  });
}

/** Answers Google's return to the backend after it asked for access to a Foyer calendar, and on a
 *  local backend, the address that connects a member to the fake Google. Gives null for any other
 *  request. */
export async function handleGoogleCalendar(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname === connectingPath && isLocalBackend() && isLocalAddress(url)) {
    return connectLocally(request, url);
  }
  const returned = url.searchParams.get("state")?.startsWith(statePrefix) ?? false;
  if (url.pathname !== googleCallbackPath || !returned) return null;
  return request.method === "GET"
    ? finishConnecting(request, url)
    : new Response(null, { status: 405 });
}

async function connectLocally(request: Request, url: URL): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const household = householdOf(request);
  const member = await household.joinWithoutGoogle(url.searchParams.get("email") ?? "");
  if (!member || member === "on-hold") {
    return new Response("Nobody in the household has that email.", { status: 400 });
  }
  const subject = (await household.googleSubjectOf(member.id)) ?? "";
  const connected = await household.connectGoogle(member.id, {
    subject,
    code: fakeGoogle.codeFor(subject, allScopes, householdNameOf(request.headers, url)),
    codeVerifier: newSecret(),
    redirectUri: `${url.origin}${googleCallbackPath}`,
    timeZone: url.searchParams.get("time-zone") ?? "UTC",
  });
  return connected === "connected"
    ? new Response(null, { status: 204 })
    : new Response(`The fake Google didn't let Foyer in: ${connected}`, { status: 409 });
}

async function finishConnecting(request: Request, url: URL): Promise<Response> {
  const client = calendarClient();
  const [payload = "", signature = ""] = (url.searchParams.get("state") ?? "")
    .slice(statePrefix.length)
    .split(".");
  const key = client && (await signingKey(client));
  const connecting = key && (await readState(key, payload, signature));
  if (!key || !connecting) return returnToApp(url, "web", "failed");
  const { app, memberId, timeZone } = connecting;
  if (url.searchParams.get("error") === "access_denied") return returnToApp(url, app, "connected");
  const code = url.searchParams.get("code");
  const household = householdOf(request);
  const subject = await household.googleSubjectOf(memberId);
  if (!code || !subject) return returnToApp(url, app, "failed");
  const connected = await household.connectGoogle(memberId, {
    subject,
    code,
    codeVerifier: await verifierFor(key, payload),
    redirectUri: `${url.origin}${googleCallbackPath}`,
    timeZone,
  });
  return returnToApp(url, app, connected);
}

async function readState(
  key: CryptoKey,
  payload: string,
  signature: string,
): Promise<Connecting | null> {
  const signed = await crypto.subtle
    .verify("HMAC", key, bytesIn(signature), new TextEncoder().encode(payload))
    .catch(() => false);
  if (!signed) return null;
  const connecting = JSON.parse(new TextDecoder().decode(bytesIn(payload))) as Connecting;
  return connecting.expiresAt > Date.now() ? connecting : null;
}

function returnToApp(url: URL, app: ConnectingApp, became: Connected): Response {
  const address = new URL(
    app === "ipad" ? "foyer://google-calendar" : `${url.origin}/new/settings`,
  );
  if (became !== "connected") {
    address.searchParams.set(app === "ipad" ? "error" : "google-calendar-error", became);
  }
  const headers = { Location: address.toString(), "Cache-Control": "no-store" };
  return new Response(null, { status: 302, headers });
}

function verifierFor(key: CryptoKey, payload: string): Promise<string> {
  return sign(key, `verifier.${payload}`);
}

async function signingKey(client: GoogleClient): Promise<CryptoKey> {
  const hmac = { name: "HMAC", hash: "SHA-256" };
  const bytes = new TextEncoder().encode(client.secret);
  const secret = await crypto.subtle.importKey("raw", bytes, hmac, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(keyLabel));
  return crypto.subtle.importKey("raw", derived, hmac, false, ["sign", "verify"]);
}

async function sign(key: CryptoKey, text: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(signature));
}

function bytesIn(text: string): Uint8Array {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}
