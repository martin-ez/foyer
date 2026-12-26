# The command line

`foyer` does in Foyer what you can do in the app, as you. It's made for AI agents and scripts first, and works as well for people who like a terminal.

## Use it

It needs Node 22 or newer. Install it from your own Foyer, then connect it, which opens a page where you say yes:

```bash
npm install -g https://foyer.<subdomain>.workers.dev/cli.tgz
foyer auth login
```

Then, for example:

```bash
foyer calendar today
foyer item add "Buy candles" --in Groceries --date 2026-12-28
foyer item search candles
foyer space show Groceries
foyer history undo
```

- **To find a command,** start with `foyer help`. Every command takes `--help`, with examples and their answers.
- **For an agent,** `foyer help agents` says how to work well in someone's household.
- **For a script,** every command takes `--json`, and each kind of failure has its own exit code.
- **Where nobody can open a page,** such as in the cloud, make a key in **Settings > Connected apps** and set it as `FOYER_KEY`.

**Settings > Connected apps** shows what it did, with Undo for 30 days, and disconnects it. An AI app without a terminal can use [the MCP server](../server/src/connector/README.md), which runs the same commands.

## How it works

- **It holds no rules about what's in Foyer** ([why](../../decisions/how-does-the-command-line-work.md)). It turns words into calls to the backend, and the answers into words, so an old command can't get Today or the Budget wrong.
- **Each kind of thing has a file,** such as `src/item.ts` and `src/budget.ts`, listed in `src/roots.ts`. Each command there carries its own help and examples, and tests fail when one is missing or an example doesn't run.
- **`src/tools.ts`** makes the commands into the MCP server's tools.
- **It has no dependencies,** and isn't on npm. Every deploy packs it with `scripts/pack.mjs`, and the household serves it at `/cli.tgz`, so it always fits its backend.

[The backend's README](../server/README.md#run-it-locally) says how to try a change.
