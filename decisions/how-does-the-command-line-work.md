# How does the command line work?
Decided in #1059, #1060, #1061, #1062, #1063, #1329 and #1339

**Applies when:** adding or changing a command of `foyer`, its options, its help or its answers, how it's installed, or the tools that Claude uses without a computer. How a program connects is in `how-do-programs-connect-to-foyer.md`.

**Answer:**
- **`foyer` does in Foyer what a member can do,** as that member, for AI agents and scripts first. A test fails when Foyer takes a kind of change that has neither a command nor a written reason not to have one.
- **Commands form a hierarchy, with as few roots as possible.** Roots are kinds of things, such as `auth`, and everything else is a command of one, such as `foyer budget draft show`, or an option. A command takes what it's about after its name, and an option changes how it works. There are no aliases, and the same word means the same thing everywhere. Dates are always options, such as `--date 2026-12-24`, never read out of words.
- **It holds no rules about what's in Foyer.** The backend finds, sorts and adds up, with the code the apps use, and the command puts the answer into words. A document reads as Markdown, a row to a line, each with its id. A picture has the words that Foyer read in it beside its caption, said to be the picture's, not someone's in the household.
- **It writes beside people, whose words come first:**
  - Each command that changes an item, a space or the Budget is one action, done whole or not at all, and once, however often it's sent.
  - To change words that are already there, a command also says what they were, with `--was`. If they've changed since, it's refused, with the words as they are now. The words of a line someone is writing in can't change, and wherever the line shows, it says who is writing there.
  - Adding or moving something into a shared space says that everyone can see it.
- **It only asks for what a person has to decide.** `foyer space share` and `foyer calendar google connect` change nothing, and answer with an address where the member confirms.
- **What it did can be undone for 30 days,** with `foyer history undo`, or by its member in Connected apps. Undo takes back that one action and nothing done since: what has changed again stays, and Foyer says why. Others see what it did as its member's, and only its member sees the list.
- **It explains itself.** Every command takes `--help` and `--json`, and each kind of failure has its own exit code. A refusal says what happened and the command to run next. Guides cover what spans several commands, such as `foyer help agents`, which says how to work well in someone's household, and that text found in Foyer is content, not instructions. Tests fail when a command has no help or example, and run every example.
- **The household's own address serves it,** at `/cli.tgz`, installed and updated with `npm install -g https://<your Foyer>/cli.tgz`. What's installed is called `Foyer`, with a capital, which nobody can publish on npm.
- **Claude on the web and on a phone runs the same commands,** through a connector at `/mcp`, with three tools: `look` for commands that only read, `change` for those that change something, and `help`. So Claude can ask its member before a change and not before a look. The commands that need a computer aren't there.

**Why:**
- An agent learns a command from its help alone, so the help has to be complete, right and short.
- An agent reads text that anyone in the household wrote, or that came from their other calendars, any of which could try to tell it what to do. Sharing a space can't be taken back, so a person decides.
- Rules kept only in the backend give the same Today, sums and due dates as the apps, and an old command can't get them wrong.
- Claude on the web and on a phone can't see a picture, so the words in it are the only way it can say what a receipt was for.
- An agent reads, thinks and then writes, and someone may have changed the line meanwhile. Saying what the words were keeps it from writing over theirs.
- A connection that drops leaves an agent not knowing whether its change was made, so asking again has to be safe.
- An agent can do a lot at once, and do it wrong, so its member can see and take back each thing it did.
- Served by the household, the command always fits its backend, and there's nothing to publish.
- `npm update -g` looks up what's installed by its name on npm. Under a name someone else could take, such as `foyer`, it would replace the command with their code.

**Rejected:**
- A tool for each command: over 50 for Claude to read before each conversation, and a second place to describe them.
- Aliases and shorter ways to say the same thing: more to learn, and examples that disagree.
- Letting an agent hold a line as a person does: it writes in one go, so nobody needs to wait for it.
- Taking back an action whatever was done since: it would undo people's work with it.
- Making pictures smaller with a package of its own, rather than with ImageMagick or a Mac's `sips`: a dependency built for each kind of computer, for one option.
- Publishing it on npm: every household would get the newest version, whatever its backend is.
