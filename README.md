<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/title-dark.png">
    <img src=".github/readme/title-light.png" alt="Foyer" height="80">
  </picture>
</h1>

A household planner for tasks, calendar and notes that feels like paper.

## How we got here

To keep our house on track, we make use of a suite of amazing apps: Todoist, Google Calendar, Notion, and GoodNotes. They are all good at what they do, but they are disconnected, and more importantly, it constantly feels like work.

Foyer is my attempt to create an intuitive bridge that brings these useful blocks together, making it feel tangible and fun to use. It is very opinionated and tailored to how we want to organize our household, and it is far from a complete replacement for those tools.

## Embrace the mess

The underlying idea of Foyer is to embrace the mess of a household planner: a hub is where everyone can grab a marker and scribble, while still holding important information for everyone.

This gives us the building blocks of Foyer:

- **Items** are everything you put in Foyer. A task, an event and a note are the same thing, with a box to tick, a date or a time set on it when it needs one.
- **Documents** are what's inside an item: text, headings, pictures and other items, in the order you want. You can open any item and write in it.
- **Spaces** are the container where your items live. They can be private for projects, or shared to hold household things.

Using these building blocks, Foyer can build a couple of useful views:

- **Today**. What there is to do and where to be today, from every space you see.
- **Calendar**. Everything with a date, by day, week and month, in step with Google Calendar.
- **Inbox**. Quickly capture what needs to get done, and sort it into a space later.
- **Budget**. A monthly view of income, bills and budgets.
- **Habits**. What you'd like to do often, and every day you did it, as a quilt only you see. The first is a small puzzle, new each day.

## Use it in your household

[SETUP.md](SETUP.md) takes you, or an agent, through putting Foyer on your own Cloudflare account and your devices, within the free plan. It also says what to replace to run it somewhere else.

## Use it from AI apps and a terminal

AI agents and scripts can do in Foyer what you can: look up what's on this week, add to a list or try out a change to the Budget. There are two ways in:

- **[The MCP server](apps/server/src/connector/README.md)** is for AI apps, on the web, a phone or a computer.
- **[The command line](apps/cli/README.md),** `foyer`, is for agents and scripts with a terminal, and for you.

Both act as whoever connected them, who sees in Settings what they did and can undo most of it. [SETUP.md](SETUP.md#connect-ai-apps-and-a-terminal) says how to connect them.

## How it's put together

One Cloudflare Worker serves the app and answers it. Behind it, one Durable Object holds the household, and every device keeps a copy of what its person can see, so Foyer opens at once and works offline.

```mermaid
flowchart LR
  devices["Web app and iPad app"] <-->|sync| worker[Worker]
  programs["Command line, AI apps, iOS Shortcut"] -->|calls| worker
  worker <--> household[("The household")]
  household <--> google[Google Calendar]
  household -->|weekly copy| r2[(R2)]
  household -->|search| ai[Workers AI]
```

Each folder's README says how that part works:

| Folder | What's in it |
| --- | --- |
| [`apps/client`](apps/client/README.md) | The app, for the web and the iPad |
| [`apps/server`](apps/server/README.md) | The backend: the Worker, the household's store and [the MCP server](apps/server/src/connector/README.md) |
| [`apps/cli`](apps/cli/README.md) | `foyer`, the command line, whose commands the MCP server runs too |
| [`packages/shared`](packages/shared/README.md) | The contracts between them, and the rules they share |
| [`packages/search-benchmark`](packages/search-benchmark/README.md) | A made-up household that measures how well search finds things |
| [`decisions`](decisions/) | Why Foyer works the way it does, one question per file |

## Run it locally

On macOS or Linux, with no account anywhere:

```bash
./scripts/setup.sh
cp apps/server/.dev.vars.example apps/server/.dev.vars
```

Then run each of these in its own terminal:

```bash
pnpm --filter @foyer/server dev
```

```bash
pnpm --filter @foyer/client web
```

Open `http://localhost:8787/auth/dev?email=you@example.com`, which signs you in without Google. **Settings > Add made-up pages** fills the household with something to look at.

## Work on it

- **`pnpm check`** checks types, linting, formatting, the contracts and the design's values, and **`pnpm test`** runs the tests. CI runs both on every pull request. `pnpm format` fixes the formatting.
- **[The app's checks](apps/client/README.md#check-it)** try the whole app in a browser or on an iPad simulator.
- **To add a package,** use `pnpm --filter <package> add --save-catalog <name>`, so the whole workspace shares one version. One that needs React Native or Expo goes in [with `expo install`](apps/client/README.md#packages).
- **To move to another Node version,** change `.nvmrc`, and `engines` and `devEngines.runtime` in `package.json`, together. pnpm downloads that version and runs everything on it, whichever Node your shell finds.
- **Agents** follow [AGENTS.md](AGENTS.md).

## Licence

Foyer is under the [MIT licence](LICENSE), but for the lists of words in [`packages/shared/src/words/`](packages/shared/src/words/README.md#licence), which are under CC BY-SA 4.0.
