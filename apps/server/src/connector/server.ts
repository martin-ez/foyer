import { aboutTools, type Tool, tools, useTool } from "@foyer/cli/tools";
import { createMcpHandler, fromJsonSchema, McpServer } from "@modelcontextprotocol/server";
import { handleCall } from "../calls";

/** Answers a message that an app sends the connector with a key that works, such as to list the
 *  tools or to use one. */
export function answerMessage(request: Request, key: string): Promise<Response> {
  return createMcpHandler(() => serverFor(request, key)).fetch(request);
}

function serverFor(request: Request, key: string): McpServer {
  const server = new McpServer(
    { name: "Foyer", version: "1" },
    { instructions: aboutTools, capabilities: { tools: { listChanged: false } } },
  );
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
  return (await handleCall(call)) ?? new Response(null, { status: 404 });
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
