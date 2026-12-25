import type { SigningIn } from "../connections";
import { connectorPath } from "./addresses";
import {
  clientDocumentAt,
  letsAnswerGoTo,
  staysOnComputer,
  trustedPublisher,
} from "./client-document";

/** An app that opened the page where a member lets it connect: who it is, and how to answer it. */
export type AppAsking = SigningIn & {
  publisher: string;
  /** The host the answer goes to, or "" when it stays on the member's computer. */
  goesTo: string;
  /** The address that gives the app the answer, whichever it is. */
  answerWith: (answer: { code: string } | { error: "access_denied" }) => string;
};

/** Reads what an app asks for in the query it opened the page with, and checks it against the app's
 *  published document. Null when it can't connect. `origin` is of the address the page is at. */
export async function readAsking(query: string, origin: string): Promise<AppAsking | null> {
  const asked = new URLSearchParams(query);
  const clientId = asked.get("client_id") ?? "";
  const redirectUri = asked.get("redirect_uri") ?? "";
  const codeChallenge = asked.get("code_challenge") ?? "";
  const resource = asked.get("resource");
  const asksRightly =
    asked.get("response_type") === "code" &&
    asked.get("code_challenge_method") === "S256" &&
    /^[\w-]{43}$/.test(codeChallenge) &&
    (resource === null || isConnector(resource, origin));
  if (!asksRightly) return null;
  const document = await clientDocumentAt(clientId);
  if (!document || !letsAnswerGoTo(document, redirectUri)) return null;
  return {
    clientId,
    name: document.name,
    redirectUri,
    codeChallenge,
    publisher: trustedPublisher,
    goesTo: staysOnComputer(redirectUri) ? "" : new URL(redirectUri).host,
    answerWith: (answer) => {
      const address = new URL(redirectUri);
      for (const [name, value] of Object.entries(answer)) address.searchParams.set(name, value);
      const state = asked.get("state");
      if (state !== null) address.searchParams.set("state", state);
      address.searchParams.set("iss", origin);
      return address.href;
    },
  };
}

/** Whether what an app wants keys for is the connector of the Foyer at `origin`. */
export function isConnector(resource: string, origin: string): boolean {
  return resource === `${origin}${connectorPath}` || resource === `${origin}${connectorPath}/`;
}
