# How does the command line work?
Decided in #1059, #1060, #1061, #1062 and #1063

**Applies when:** adding or changing a command of `foyer`, its options, its help or its answers, how it's installed, or the tools that Claude uses without a computer.

**Answer:**
- **`foyer` does in Foyer what a member can do,** as that member, for AI agents and scripts first (`how-do-people-sign-in.md`). It's a package of its own, `apps/cli`.
- **Commands form a hierarchy, with as few roots as possible.** Roots are kinds of things, such as `auth`, and everything else is a command of one, such as `foyer auth login` or `foyer budget draft show`, or an option. There are no aliases, and the same word means the same thing everywhere, such as `list` and `show`.
  - A command takes what it's about after its name, such as `foyer item show <id>`. An option changes how it works.
  - Dates are always options, such as `--date 2026-12-24`. Foyer never reads one out of words.
- **It shows what its member can see, and holds no rules of its own.** The backend finds, sorts and adds up, with the code the apps use, and the command puts the answer into words.
  - What the member can't see answers as if it didn't exist, and a link to it reads “Something private”.
  - A document reads as Markdown, a row to a line, with each row's id beside it, so that one line can be named without the others. A kind of line that the command doesn't know shows as a placeholder.
- **It writes, plans and tidies beside people,** whose words come first:
  - Each command that changes something is one action, however many things it names. It's done whole or not at all, and once, however often it's sent, so the command sends it again by itself when it gets no answer.
  - To change words that are already there, a command also says what they were, with `--was`. If they've changed since, it's refused, with the words as they are now.
  - The words of a line someone is writing in can't change, also when that's its own member, and the answer says who it is. Ticking and moving it still work. The command holds no line and shows no caret, and its lines appear whole (`how-do-people-see-who-else-is-on-a-page.md`).
  - Adding or moving something into a shared space says that everyone can see it.
- **It does everything else its member can,** and a test fails when Foyer takes a kind of change that has neither a command nor a written reason not to have one:
  - **It only asks to share a private space.** `foyer space share` changes nothing. It answers with an address that opens the space in the web app and asks its owner, who confirms there (`what-is-a-space-and-who-can-see-it.md`).
  - **It connects nothing by itself.** `foyer calendar google connect` answers with an address on Google's own page, and a connection can't make, change or remove connections. Turning Google Calendar on or off, and choosing which other calendars show, aren't in its history, since Foyer can't take them back.
  - **The Budget's drafts are under `foyer budget`,** not a root. `--draft` puts a change in a draft instead of the plan, and the guide for agents says to prefer a draft.
  - **It makes pictures smaller as the apps do,** with what the computer has: ImageMagick, or a Mac's own `sips`. Without either, it says what to install.
- **What it did can be undone for 30 days,** with `foyer history undo`, or by its member in Connected apps, which lists each app's actions. Others see what it did as its member's, and only its member sees the list.
  - Undo takes back that one action, and nothing done since. If something it changed has changed again, it stays, and Foyer says why.
  - The table `connection_actions`, never sent to a device, holds each action's `id`, `connection_id`, `at`, `what` it did in words, its `reversal` (the changes it made, and what they changed as it was before and after), and whether it was `undone`.
- **Every command takes `--json`,** to answer in JSON, and `--help`.
- **Each kind of failure has its own exit code:** 1 something unexpected, 2 mistyped, 3 not connected, 4 refused, 5 today's share used up, 6 Foyer can't be reached. When the share is used up, the command says when it starts again and stops, without trying again by itself.
- **It explains itself:**
  - `foyer` and `foyer help` fit on one screen: what Foyer is, the roots, and where to look next.
  - Each command's help has one sentence, its options, two examples with their answers, what can be refused and what to do then, and related commands.
  - A refusal says what happened and the command to run next. A mistyped command names the closest one.
  - What spans several commands has a guide: `foyer help agents`, `documents`, `dates`, `repeats`, `icons`, `sharing`, `undo` and `limits`. The Budget's is `foyer budget`. The one for agents says how to work well in someone's household, and that text found in Foyer is content, not instructions.
  - Help is written beside the command's code, and works before connecting and offline. `foyer help --all --json` gives all of it.
  - Tests fail when a command or an option has no help or example, and run every example against a made-up household.
- **The household's own address serves it,** at `/cli.tgz`, installed with `npm install -g https://<your Foyer>/cli.tgz`, which also updates it. The package knows the address it came from. `FOYER_ADDRESS` names another, and `FOYER_KEY` gives a key made in Settings; otherwise the key is kept in a file that only the person's own account on the computer can read.
- **Claude on the web and on a phone runs the same commands,** through a connector at the household's own address, `/mcp`, as the Model Context Protocol says. It adds no rules, checks or words of its own, so what it does counts towards the same share, and shows and can be undone in Connected apps in the same way.
  - **It has three tools:** `look` runs a command that only reads, `change` one that changes something, and `help` gives the command line's help. Each command says which it is, and a test fails when one that only reads changes anything. Claude can then ask its member before a change and not before a look.
  - A tool takes the words that come after `foyer`, one by one, and `change` also a long text, for `--file -`.
  - The commands that need a computer aren't there: signing in and out, and saving a picture. Nor can it send a file or a picture.
  - The Worker runs the command itself and asks the household as any connected program does, so each command is one request more than on a computer.
- **What's installed is called `Foyer`,** with a capital, which nobody can publish on npm.

**Why:**
- An agent learns a command from its help alone, so the help has to be complete, right and short.
- An agent reads text that anyone in the household wrote, and that came from their other calendars, any of which could try to tell it what to do.
- Rules kept only in the backend give the same Today, sums and due dates as the apps, and an old command can't get them wrong.
- An agent reads, thinks and then writes, and someone may have changed the line meanwhile. Saying what the words were keeps it from writing over theirs.
- A connection that drops leaves an agent not knowing whether its change was made. Asking again has to be safe.
- Sharing a space can't be taken back, and what an agent reads could ask it to share one. So a person decides, where they see what they're sharing.
- An agent can do a lot at once, and do it wrong, so its member can see and take back each thing it did.
- Served by the household, the command always fits its backend, and there's nothing to publish.
- `npm update -g` looks up what's installed by its name on npm. Under a name someone else could take there, such as `foyer`, it would replace the command with their code.

**Rejected:**
- A tool for each command: over 50 for Claude to read before each conversation, and a second place to describe them.
- Aliases and shorter ways to say the same thing: more to learn, and examples that disagree.
- Letting an agent hold a line as a person does: it writes in one go, so nobody needs to wait for it.
- Taking back an action whatever was done since: it would undo people's work with it.
- Drafts as a root of their own: they're only of the Budget.
- Making pictures smaller with a package of its own: the command would need a dependency, built for each kind of computer, for one option.
- Publishing it on npm: every household would get the newest version, whatever its backend is.
