import { householdOf } from "../households";
import { connectorPath, keysPath, resourcePath, signInPath } from "./addresses";
import { describeResource, describeSignIn, giveKeys } from "./sign-in";

/** Answers an app that uses Foyer through its connector, such as Claude: its tools, and how it signs
 *  in to use them. Gives null for any other request. */
export async function handleConnector(request: Request): Promise<Response | null> {
  switch (new URL(request.url).pathname) {
    case connectorPath:
      return answerApp(request);
    case keysPath:
      return giveKeys(request);
    case resourcePath:
    case "/.well-known/oauth-protected-resource":
      return describeResource(request);
    case signInPath:
      return describeSignIn(request);
    default:
      return null;
  }
}

async function answerApp(request: Request): Promise<Response> {
  const key = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return signInFirst(request);
  const answer = await householdOf(request).answerApp(key, request);
  return answer ?? signInFirst(request, "invalid_token");
}

function signInFirst({ url }: Request, error?: string): Response {
  const described = `resource_metadata="${new URL(resourcePath, url).href}"`;
  const challenge = error ? `error="${error}", ${described}` : described;
  return new Response(null, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer ${challenge}` },
  });
}
