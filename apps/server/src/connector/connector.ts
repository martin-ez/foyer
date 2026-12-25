import { aboutTools, type Tool, tools, useTool } from "@foyer/cli/tools";
import { createMcpHandler, fromJsonSchema, McpServer } from "@modelcontextprotocol/server";
import { handleDocumentsCall } from "../documents-calls";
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
  const { is } = await householdOf(request).connectionStatus(key);
  if (is === "unauthenticated") return signInFirst(request, "invalid_token");
  return createMcpHandler(() => serverFor(request, key)).fetch(request);
}

function signInFirst({ url }: Request, error?: string): Response {
  const described = `resource_metadata="${new URL(resourcePath, url).href}"`;
  const challenge = error ? `error="${error}", ${described}` : described;
  return new Response(null, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer ${challenge}` },
  });
}

function serverFor(request: Request, key: string): McpServer {
  const server = new McpServer({ name: "Foyer", version: "1" }, { instructions: aboutTools });
  for (const tool of tools) {
    const { name, title, description } = tool;
    const inputSchema = tool.takesText ? wordsAndText : onlyWords;
    const annotations = annotationsOf(tool);
    server.registerTool(name, { title, description, inputSchema, annotations }, async (input) => {
      const { written, failed } = await useTool(name, input, {
        address: new URL(request.url).origin,
        key,
        fetch: (address, init) => askFoyer(request, address, init),
        wait: (seconds) => new Promise((done) => setTimeout(done, seconds * 1000)),
      });
      return { content: [{ type: "text", text: written }], isError: failed };
    });
  }
  return server;
}

function annotationsOf({ name }: Tool) {
  const changes = name === "change";
  return { readOnlyHint: !changes, destructiveHint: changes, openWorldHint: false };
}

async function askFoyer(
  { headers }: Request,
  address: string,
  init: RequestInit & { headers: Record<string, string> },
): Promise<Response> {
  const cookie = headers.get("Cookie");
  const call = new Request(address, {
    ...init,
    headers: cookie ? { ...init.headers, Cookie: cookie } : init.headers,
  });
  return (await handleDocumentsCall(call)) ?? new Response(null, { status: 404 });
}

const words = {
  type: "array",
  items: { type: "string" },
  description:
    'The command, one word to an item, such as ["item", "set", "<id>", "--date", "2026-12-24"]. A title or a sentence is one item too. Nothing reads quotes or backslashes, so don\'t add any.',
} as const;

const text = {
  type: "string",
  description: "A long text in Markdown, for a command with --file - in its words.",
} as const;

const onlyWords = fromJsonSchema<{ words: string[]; text?: string }>({
  type: "object",
  properties: { words },
  required: ["words"],
});

const wordsAndText = fromJsonSchema<{ words: string[]; text?: string }>({
  type: "object",
  properties: { words, text },
  required: ["words"],
});
