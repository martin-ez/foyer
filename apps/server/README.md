# The backend

One Cloudflare Worker, called `foyer`, which serves the web app and answers it, and one Durable Object, which holds the household.

## How it works

- **The Worker is a doorway** (`src/index.ts`). It works out who is asking, and passes them on to the household. It keeps nothing.
- **The household is one Durable Object** (`src/documents.ts`), with everything in its own SQLite. As everything goes through one place, in order, two people's changes never race each other. It keeps the current version of each row, not a history.
- **Devices sync over a WebSocket** (`src/sync.ts`, `src/live.ts`). They send changes, and get the rows their person can see ([why](../../decisions/how-do-devices-stay-in-sync.md)).
- **Programs make calls instead** (`src/api/`), since they have no copy of the household. [The MCP server](src/connector/README.md) runs the [command line's](../cli/README.md) commands on top of them, for AI apps.
- **One alarm does what the household does by itself:** keeping Google Calendar in step (`src/google/`), copying itself to R2 (`src/backups.ts`), indexing for search (`src/search/`) and erasing what was deleted 30 days ago. Each works in small steps, because the free plan allows little CPU at a time.
- **A change to what's stored** goes at the end of the list in `src/migrations.ts`, and runs once in each household as it next starts. Never change one that's on `main`.

The records on [the household](../../decisions/what-is-a-household-and-who-can-join-it.md), [signing in](../../decisions/how-do-people-sign-in.md), [Google Calendar](../../decisions/how-does-foyer-keep-google-calendar-in-step.md), [search](../../decisions/how-does-search-work.md) and [the free plan](../../decisions/how-does-foyer-show-its-use-of-the-free-plan.md) say why.

## Run it locally

`pnpm --filter @foyer/server dev` runs it at `http://localhost:8787`, with its settings in `.dev.vars` and the household in `.wrangler/state`. It needs no Cloudflare or Google account: stand-ins take the place of Workers AI (`src/fake-models.ts`) and Google Calendar (`src/fake-google.ts`). It forwards the app's pages to Expo's development server, so start [the app](../client/README.md#run-it) too.

These addresses work only locally, while `.dev.vars` sets `DEV_SIGN_IN=1`:

| Address | What it does |
| --- | --- |
| `/auth/dev?email=…` | Signs in as someone in `HOUSEHOLD_MEMBERS`, without Google. `&return=/settings` opens that page after, `&app=ipad` returns to the iPad app, and `&household=<name>` signs in to another household, which starts empty |
| `/auth/dev/google/calendar` | The fake Google's calendars: change them as someone would in Google, or have Google refuse things |
| `POST /auth/dev/connect-google-calendar?email=…` | Connects someone to the fake Google without its page. `&time-zone=Europe/Madrid` sets their calendar's |
| `POST /auth/dev/take-offline?email=…&seconds=…` | Has someone's devices work offline for that long. `0` brings them back |
| `POST /auth/dev/end-sessions?email=…` | Signs someone out everywhere |
| `POST /auth/dev/remove-from-allowlist?email=…` | Takes someone out of the household until the backend restarts |

- **Start afresh** by stopping it and deleting `.wrangler/state`. You need to when it answers that a storage change failed, which happens once `main` brings in a change ahead of your branch's own.
- **The fake Google forgets everything** when the backend restarts, and Google Calendar then turns itself off.
- **The command line** installs from here with `npm install -g http://localhost:8787/cli.tgz`. After changing it, restart the backend and install it again.
- **The MCP server** is at `http://localhost:8787/mcp`, for [an app that you connect](src/connector/README.md#connecting-an-app).
- **To sign in with Google itself,** fill in the client in `.dev.vars`, and add `http://localhost:8787/auth/google/callback` to its redirect URIs.

## Tests

`pnpm --filter @foyer/server test` runs them in the Workers runtime, with settings of their own in `vitest.config.ts`.

- **What the runtime prints isn't a failure,** such as `NOSENTRY SQLite alarm …`, or addresses after `Application called deleteAllDurableObjects()`. Failed tests are listed at the end.
- **A test that fakes the date to run the alarm starts years ahead,** such as in 2036. The runtime's own clock isn't faked, so it would run an alarm set for a time that's past.

## Deploying

`pnpm --filter @foyer/server run deploy` exports the web app, packs the command line beside it, and deploys both with the Worker. Cloudflare runs it on every push to `main`, without waiting for CI ([why](../../decisions/how-do-changes-reach-the-household.md)). To change what a deploy does, change that script, not the dashboard. [SETUP.md](../../SETUP.md) sets it all up.

## Previewing a branch

A preview runs a branch at `https://preview-foyer.<subdomain>.workers.dev`, with data of its own. There's one at a time, and each replaces the last. Start one in either of two ways:

- **Label its pull request** `preview`, or `preview: copy` to load the household's latest copy too. The Preview workflow comments with the address, and takes the label off again.
- **From your computer,** run `pnpm --filter @foyer/server preview`, with `--copy latest` to load the copy.

A preview with a copy holds the household's real data, so Google Calendar is off there: it would write to the household's own calendars. On one without, connect only a spare Google account, since disconnecting yours would disconnect it from the household too.

A browser that opened an earlier preview shows that one first. Open it again for the new one.

**Once, before the first:**

1. Add `https://preview-foyer.<subdomain>.workers.dev/auth/google/callback` to the Google client's redirect URIs.
2. Set `HOUSEHOLD_MEMBERS`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for previews, each with `pnpm --filter @foyer/server exec wrangler preview base-config secret put <NAME>`.
3. For the labels, create both on GitHub, turn on Actions if your repository is a fork, and add two Actions secrets: `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN`, an account API token made from the "Edit Cloudflare Workers" template. That token can change the household's Worker too, so keep it only there.

## Copies and restoring

The household copies itself to the `foyer-backups` bucket every week and keeps the last 4, and Cloudflare can roll it back to any moment in the last 30 days ([why both](../../decisions/how-is-the-households-data-backed-up.md)).

**A restore loses everything since, for everyone.** First set a long random secret, such as one from `openssl rand -base64 32`, on the Worker, and the same in your shell:

```bash
pnpm --filter @foyer/server exec wrangler secret put RESTORE_TOKEN
export RESTORE_TOKEN=<the same secret>
export FOYER_BACKEND_URL=https://foyer.<subdomain>.workers.dev
```

Then run one of these. Both restores ask before they start:

| Command | What it does |
| --- | --- |
| `pnpm --filter @foyer/server copy` | Copies the household now, such as before something risky |
| `pnpm --filter @foyer/server restore --at 2027-01-10T21:30:00Z` | Rolls back to that moment, and says how to undo it |
| `pnpm --filter @foyer/server restore --copy latest` | Loads the newest copy, or one named, such as `documents/2027-01-10`. The only way back after 30 days, or once the household is deleted |

Afterwards:

- **Devices download the household again** by themselves, and send what they hadn't sent. Whoever was signed in at that moment still is.
- **Connected apps** have to be connected again.
- **Google Calendar** is right about events: what changed there since comes back. After loading a copy, each member connects Google again first. Someone who turned it on since the restored moment turns it on again, and deletes the older of their two Foyer calendars.

To try it locally, set `RESTORE_TOKEN` in `.dev.vars`. Only copies work there: the local runtime can't roll back.
