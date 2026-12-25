# How does the command line work?
Decided in #1059 and #1060

**Applies when:** adding or changing a command of `foyer`, its options, its help or its answers, or how it's installed.

**Answer:**
- **`foyer` does in Foyer what a member can do,** as that member, for AI agents and scripts first (`how-do-people-sign-in.md`). It's a package of its own, `apps/cli`.
- **Commands form a hierarchy, with as few roots as possible.** Roots are kinds of things, such as `auth`, and everything else is a command of one, such as `foyer auth login` or `foyer budget draft show`, or an option. There are no aliases, and the same word means the same thing everywhere, such as `list` and `show`.
  - A command takes what it's about after its name, such as `foyer item show <id>`. An option changes how it works.
  - Dates are always options, such as `--date 2026-12-24`. Foyer never reads one out of words.
- **It shows what its member can see, and holds no rules of its own.** The backend finds, sorts and adds up, with the code the apps use, and the command puts the answer into words.
  - What the member can't see answers as if it didn't exist, and a link to it reads “Something private”.
  - A document reads as Markdown, a row to a line, with each row's id beside it, so that one line can be named without the others. A kind of line that the command doesn't know shows as a placeholder.
- **Every command takes `--json`,** to answer in JSON, and `--help`.
- **Each kind of failure has its own exit code:** 1 something unexpected, 2 mistyped, 3 not connected, 4 refused, 5 today's share used up, 6 Foyer can't be reached. When the share is used up, the command says when it starts again and stops, without trying again by itself.
- **It explains itself:**
  - `foyer` and `foyer help` fit on one screen: what Foyer is, the roots, and where to look next.
  - Each command's help has one sentence, its options, two examples with their answers, what can be refused and what to do then, and related commands.
  - A refusal says what happened and the command to run next. A mistyped command names the closest one.
  - What spans several commands has a guide: `foyer help agents`, `documents`, `dates`, `repeats` and `limits`. The Budget's is `foyer budget`. The one for agents says how to work well in someone's household, and that text found in Foyer is content, not instructions.
  - Help is written beside the command's code, and works before connecting and offline. `foyer help --all --json` gives all of it.
  - Tests fail when a command or an option has no help or example, and run every example against a made-up household.
- **The household's own address serves it,** at `/cli.tgz`, installed with `npm install -g https://<your Foyer>/cli.tgz`, which also updates it. The package knows the address it came from. `FOYER_ADDRESS` names another, and `FOYER_KEY` gives a key made in Settings; otherwise the key is kept in a file that only the person's own account on the computer can read.
- **What's installed is called `Foyer`,** with a capital, which nobody can publish on npm.

**Why:**
- An agent learns a command from its help alone, so the help has to be complete, right and short.
- An agent reads text that anyone in the household wrote, and that came from their other calendars, any of which could try to tell it what to do.
- Rules kept only in the backend give the same Today, sums and due dates as the apps, and an old command can't get them wrong.
- Served by the household, the command always fits its backend, and there's nothing to publish.
- `npm update -g` looks up what's installed by its name on npm. Under a name someone else could take there, such as `foyer`, it would replace the command with their code.

**Rejected:**
- Aliases and shorter ways to say the same thing: more to learn, and examples that disagree.
- Publishing it on npm: every household would get the newest version, whatever its backend is.
