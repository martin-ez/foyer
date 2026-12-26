# The command line

`foyer` does in Foyer what a member can do, as that member, for AI agents and scripts first ([why](../../decisions/how-does-the-command-line-work.md)). Claude on the web and on a phone runs the same commands, through the backend's connector.

- **It holds no rules about what's in Foyer.** It turns words into calls to the backend, and the answers into words, so an old command can't get Today or the Budget wrong.
- **Each kind of thing has a file,** such as `src/item.ts` and `src/budget.ts`, listed in `src/roots.ts`. Each command there carries its own help and examples, and tests fail when one is missing or an example doesn't run.
- **`src/tools.ts`** makes the commands into the connector's three tools. Those that need a computer, such as adding a picture, aren't there.
- **It has no dependencies,** and isn't on npm. Every deploy packs it with `scripts/pack.mjs`, and the household serves it at `/cli.tgz`, so it always fits its backend.

[SETUP.md](../../SETUP.md#use-it-from-claude-or-a-terminal) says how to install it, and [the backend's README](../server/README.md#run-it-locally) how to try a change. `foyer help` explains the rest.
