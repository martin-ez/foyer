import { type MockInstance, vi } from "vitest";
import { toBase64Url } from "../src/secrets";
import { backendUrl, requestBackend } from "./backend";
import type { SignedIn } from "./open-app";
import { settings } from "./programs";

/** Claude on the web and on a phone, as claude.ai describes it. */
export const claude = {
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  client_name: "Claude",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
};

/** Claude Code on a member's computer, as claude.ai describes it. */
export const claudeCode = {
  client_id: "https://claude.ai/oauth/claude-code-client-metadata",
  client_name: "Claude Code",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
};

/** The keys an app got. */
export type Keys = { access_token: string; refresh_token: string; expires_in: number };

/** The address of the household's connector. */
export const connectorUrl = `${backendUrl}/mcp`;

/** Has sites answer with the documents that describe apps, each at its address. Every other request
 *  still goes out. */
export function publish(documents: Record<string, object>): MockInstance<typeof fetch> {
  const realFetch = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { url } = new Request(input, init);
    const document = documents[url];
    if (document) return Response.json(document);
    if (new URL(url).hostname.endsWith("claude.ai")) return new Response(null, { status: 404 });
    return realFetch(input, init);
  });
}

/** What an app opens the page that connects it with, and the secret that proves it's the same app
 *  that collects the answer. */
export async function askingAs(
  app: { client_id: string; redirect_uris: string[] },
  changed: Record<string, string> = {},
): Promise<{ asked: string; verifier: string; redirectUri: string }> {
  const verifier = "a-secret-that-only-the-app-knows-until-it-collects";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const [redirectUri = ""] = app.redirect_uris;
  const asked = new URLSearchParams({
    response_type: "code",
    client_id: app.client_id,
    redirect_uri: redirectUri,
    code_challenge: toBase64Url(new Uint8Array(digest)),
    code_challenge_method: "S256",
    state: "where Claude was",
    resource: connectorUrl,
    ...changed,
  });
  return { asked: asked.toString(), verifier, redirectUri: asked.get("redirect_uri") ?? "" };
}

/** Asks for keys, as an app does with a code or a refresh key. */
export function askForKeys(form: Record<string, string>): Promise<Response> {
  return requestBackend(`${backendUrl}/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ resource: connectorUrl, ...form }).toString(),
  });
}

/** Asks for new keys with a refresh key. */
export function refresh(refreshKey: string, app = claude): Promise<Response> {
  return askForKeys({
    grant_type: "refresh_token",
    refresh_token: refreshKey,
    client_id: app.client_id,
  });
}

/** Connects an app as a member from Madrid who says yes to it, and gives its keys. */
export async function connectApp({ token }: SignedIn, app = claude): Promise<Keys> {
  const { asked, verifier, redirectUri } = await askingAs(app);
  const { address } = await settings(token).approveApp({ asked, timeZone: "Europe/Madrid" });
  const answer = await askForKeys({
    grant_type: "authorization_code",
    code: new URL(address).searchParams.get("code") ?? "",
    redirect_uri: redirectUri,
    client_id: app.client_id,
    code_verifier: verifier,
  });
  return answer.json();
}

/** Sends the connector a message, as Claude does, with a key or none. */
export function sendToConnector(
  key: string | null,
  method: string,
  params: object = {},
): Promise<Response> {
  return requestBackend(connectorUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
      ...(key && { Authorization: `Bearer ${key}` }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

/** Sends the connector a message in the newest version of the protocol, as Claude on the web does. */
export function sendNewestToConnector(
  key: string,
  method: string,
  params: object = {},
): Promise<Response> {
  const about = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientInfo": { name: "claude-ai", version: "1" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  return requestBackend(connectorUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": method,
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: about } }),
  });
}

/** What the connector answers a message with. */
export async function answerOf<Result>(response: Response): Promise<Result> {
  const written = await response.text();
  const data = /^data: (.+)$/m.exec(written)?.[1] ?? written;
  return JSON.parse(data).result;
}

/** Uses one of the connector's tools, and gives what it wrote and whether it failed. */
export async function use(
  key: string,
  tool: string,
  words: string[],
  text?: string,
): Promise<{ written: string; failed: boolean }> {
  const given = { name: tool, arguments: { words, ...(text !== undefined && { text }) } };
  const result = await answerOf<{ content: { text: string }[]; isError?: boolean }>(
    await sendToConnector(key, "tools/call", given),
  );
  return {
    written: result.content.map((part) => part.text).join("\n"),
    failed: result.isError === true,
  };
}
