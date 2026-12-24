# How does the command line work?
Decided in #1059

**Applies when:** adding or changing a command of `foyer`, its options, its help or its answers, or how it's installed.

**Answer:**
- **`foyer` does in Foyer what a member can do,** as that member, for AI agents and scripts first (`how-do-people-sign-in.md`). It's a package of its own, `apps/cli`.
- **Commands form a hierarchy, with as few roots as possible.** Roots are kinds of things, such as `auth`, and everything else is a command of one, such as `foyer auth login`, or an option. There are no aliases.
- **Every command takes `--json`,** to answer in JSON, and `--help`.
- **Each kind of failure has its own exit code:** 1 something unexpected, 2 mistyped, 3 not connected, 4 refused, 5 today's share used up, 6 Foyer can't be reached. When the share is used up, the command says when it starts again and stops, without trying again by itself.
- **It explains itself:**
  - `foyer` and `foyer help` fit on one screen: what Foyer is, the roots, and where to look next.
  - Each command's help has one sentence, its options, two examples with their answers, what can be refused and what to do then, and related commands.
  - A refusal says what happened and the command to run next. A mistyped command names the closest one.
  - Help is written beside the command's code, and works before connecting and offline. `foyer help --all --json` gives all of it.
  - Tests fail when a command or an option has no help or example, and run every example against a made-up household.
- **The household's own address serves it,** at `/cli.tgz`, installed with `npm install -g https://<your Foyer>/cli.tgz`, which also updates it. The package knows the address it came from. `FOYER_ADDRESS` names another, and `FOYER_KEY` gives a key made in Settings; otherwise the key is kept in a file that only the person's own account on the computer can read.
- **What's installed is called `Foyer`,** with a capital, which nobody can publish on npm.

**Why:**
- An agent learns a command from its help alone, so the help has to be complete, right and short.
- Served by the household, the command always fits its backend, and there's nothing to publish.
- `npm update -g` looks up what's installed by its name on npm. Under a name someone else could take there, such as `foyer`, it would replace the command with their code.

**Rejected:**
- Aliases and shorter ways to say the same thing: more to learn, and examples that disagree.
- Publishing it on npm: every household would get the newest version, whatever its backend is.
