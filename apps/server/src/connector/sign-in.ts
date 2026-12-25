import { type AppKeys, hourlyKeyLifetime } from "../connection-keys";
import type { Acted } from "../connections";
import { householdOf } from "../households";
import { sha256, toBase64Url } from "../secrets";
import { askingPath, connectorPath, keysPath } from "./addresses";
import { isConnector } from "./asking";

/** Says where the connector's keys come from: Foyer itself. */
export function describeResource({ url }: Request): Response {
  const { origin } = new URL(url);
  return Response.json({
    resource: `${origin}${connectorPath}`,
    resource_name: "Foyer",
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
  });
}

/** Says how apps sign in, for those that find it out by themselves. */
export function describeSignIn({ url }: Request): Response {
  const { origin } = new URL(url);
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}${askingPath}`,
    token_endpoint: `${origin}${keysPath}`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });
}

/** Gives an app its keys, for a member's yes or for its refresh key. */
export async function giveKeys(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  const form = await formIn(request);
  if (!form) return refused("invalid_request");
  const given = (name: string) => form.get(name)?.toString() ?? "";
  const { origin } = new URL(request.url);
  if (form.has("resource") && !isConnector(given("resource"), origin)) {
    return refused("invalid_target");
  }
  const household = householdOf(request);
  switch (given("grant_type")) {
    case "authorization_code": {
      const keys = await household.collectAppKeys(given("code"), {
        clientId: given("client_id"),
        redirectUri: given("redirect_uri"),
        codeChallenge: toBase64Url(await sha256(given("code_verifier"))),
      });
      return keys ? keysAnswer(keys) : refused("invalid_grant");
    }
    case "refresh_token":
      return refreshAnswer(
        await household.refreshAppKeys(given("refresh_token"), given("client_id")),
      );
    case "":
      return refused("invalid_request");
    default:
      return refused("unsupported_grant_type");
  }
}

function refreshAnswer(acted: Acted<AppKeys>): Response {
  switch (acted.is) {
    case "done":
      return keysAnswer(acted.answer);
    case "unauthenticated":
      return refused("invalid_grant");
    case "on-hold":
      return notNow(503);
    case "limited":
      return waitUntil(acted);
  }
}

/** Answers that a daily limit is reached, and in how many seconds it starts again. */
export function waitUntil({ until }: Extract<Acted<never>, { is: "limited" }>): Response {
  const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return notNow(429, { "Retry-After": String(seconds) });
}

function notNow(status: number, headers: Record<string, string> = {}): Response {
  return Response.json(
    { error: "temporarily_unavailable" },
    { status, headers: { ...neverKept, ...headers } },
  );
}

async function formIn(request: Request): Promise<FormData | null> {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

const neverKept = { "Cache-Control": "no-store" };

function keysAnswer({ key, refreshKey }: { key: string; refreshKey: string }): Response {
  return Response.json(
    {
      access_token: key,
      token_type: "Bearer",
      expires_in: hourlyKeyLifetime / 1000,
      refresh_token: refreshKey,
    },
    { headers: neverKept },
  );
}

function refused(error: string): Response {
  return Response.json({ error }, { status: 400, headers: neverKept });
}
