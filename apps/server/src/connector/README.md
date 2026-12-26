# The MCP server

It lets AI apps use Foyer through the [Model Context Protocol](https://modelcontextprotocol.io), at your Foyer's address with `/mcp` at the end. Some apps call an MCP server a connector, as the code here does.

An app acts as the person who connected it, and can do what they can, but for a few things that take a person, such as sharing a space.

## The tools

There are three, which run the [command line's](../../../cli/README.md) commands ([why](../../../../decisions/how-does-the-command-line-work.md)):

| Tool | What it does |
| --- | --- |
| `look` | Runs a command that only reads, such as `["calendar", "today"]` |
| `change` | Runs a command that changes something, such as `["item", "add", "Buy candles"]` |
| `help` | Explains a command, or how something in Foyer works |

So an app can look things up freely, and ask before it changes anything. Commands that need a computer, such as adding a picture, aren't there.

## Connecting an app

- **With a key,** which works for any app that can send a header. Its person makes one in **Settings > Connected apps**, and the app sends it with each request, as `Authorization: Bearer <key>`.
- **By signing in,** with OAuth, for apps that Foyer knows. It asks the person first, on a page of its own. Foyer knows an app by the document that describes it, on the one site that `trustedPublisher` names in `client-document.ts`, since any site could describe an app under a familiar name.

[How programs connect](../../../../decisions/how-do-programs-connect-to-foyer.md) says how long keys last, what a day allows them, and why. [SETUP.md](../../../../SETUP.md#connect-ai-apps-and-a-terminal) has the steps.

## How it works

- **The Worker only checks that there's a key** (`connector.ts`), and the household answers (`server.ts`), as the free plan gives the Worker little CPU for each request.
- **It adds nothing of its own.** The tools, and what an app is told about Foyer, come from `apps/cli/src/tools.ts`, so a new command is there with the next deploy.

To try it locally, connect an app to `http://localhost:8787/mcp`.
