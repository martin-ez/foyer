import { connectionNameProblem } from "@foyer/shared";

/** The only site whose apps can connect by signing in. */
export const trustedPublisher = "claude.ai";

/** What an app's published document says about it. */
export type ClientDocument = { name: string; redirectUris: string[] };

const longestWait = 5000;

/** Reads the document in which a trusted site describes one of its apps, whose address is the app's
 *  id. Null when it isn't such an address, or the document can't be read or describes another. */
export async function clientDocumentAt(clientId: string): Promise<ClientDocument | null> {
  const address = URL.canParse(clientId) ? new URL(clientId) : null;
  if (address?.origin !== `https://${trustedPublisher}` || address.href !== clientId) return null;
  try {
    const answer = await fetch(clientId, {
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(longestWait),
    });
    if (!answer.ok) return null;
    const document = (await answer.json()) as Record<string, unknown> | null;
    if (document?.client_id !== clientId || !Array.isArray(document.redirect_uris)) return null;
    const redirectUris = document.redirect_uris.filter((uri) => typeof uri === "string");
    return { name: nameIn(document), redirectUris };
  } catch (error) {
    console.error(`Reading ${clientId} failed: ${error}`);
    return null;
  }
}

/** Whether an app's document lets its answer go to an address. On the computer the browser runs on,
 *  an app listens at whichever port is free, so there any port will do. */
export function letsAnswerGoTo({ redirectUris }: ClientDocument, redirectUri: string): boolean {
  if (!URL.canParse(redirectUri)) return false;
  if (redirectUris.includes(redirectUri)) return true;
  if (!staysOnComputer(redirectUri)) return false;
  return redirectUris.some(
    (uri) => staysOnComputer(uri) && withoutPort(uri) === withoutPort(redirectUri),
  );
}

/** Whether an address is of the computer that opens it. */
export function staysOnComputer(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

function withoutPort(address: string): string {
  const url = new URL(address);
  url.port = "";
  return url.href;
}

function nameIn({ client_name: given }: Record<string, unknown>): string {
  const name = typeof given === "string" ? given.trim() : "";
  return connectionNameProblem(name) === null ? name : trustedPublisher;
}
