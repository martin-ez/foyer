# Set up Foyer for your household

One deployment of Foyer is one household. It runs on Cloudflare's free plan, and people sign in with Google.

You need a GitHub, a Cloudflare and a Google account, and a computer with macOS or Linux. The iPad app also needs a Mac.

**If you're an agent:** you can run every command here. Ask the person to do what happens in a browser, which is signing in to Cloudflare and steps 2, 3 and 5, and to write the secrets in step 4 themselves, never in the chat.

## 1. Get the code

Fork this repository, then:

```bash
git clone https://github.com/<you>/foyer.git
cd foyer
./scripts/setup.sh
```

To look around first, [run it locally](README.md#run-it-locally), which needs no accounts.

## 2. Prepare Cloudflare

1. In the [dashboard](https://dash.cloudflare.com), open **Workers & Pages** and note your subdomain, under "Your subdomain". Your Foyer will be at `https://foyer.<subdomain>.workers.dev`.
2. Open **R2** and turn it on. It holds the weekly copies of your household, and may ask for a payment method, though 10 GB are free.
3. Sign in from your computer and create the bucket for the copies:

   ```bash
   pnpm --filter @foyer/server exec wrangler login
   pnpm --filter @foyer/server exec wrangler r2 bucket create foyer-backups
   ```

Keep the names `foyer` and `foyer-backups`, which the scripts expect.

## 3. Prepare Google

In the [Google Cloud console](https://console.cloud.google.com), create a project, then:

1. **Turn on the Google Calendar API,** under APIs & Services.
2. **Set up the consent screen,** in Google Auth Platform, for an **External** audience.
3. **Add these scopes,** under Data Access, for Google Calendar:
   - `https://www.googleapis.com/auth/calendar.app.created`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
   - `https://www.googleapis.com/auth/calendar.events.readonly`
4. **Publish the app to production,** under Audience. In testing, Google ends Foyer's access after 7 days. You don't need Google to verify it: people see "Google hasn't verified this app" when they connect their calendar, and continue past it.
5. **Create a client,** under Clients, of type **Web application**, with this authorized redirect URI:

   ```
   https://foyer.<subdomain>.workers.dev/auth/google/callback
   ```

   Keep its id and secret for the next step.

## 4. Deploy it

Write the secrets in `apps/server/.env.household`, which git ignores. The first is the list of who can sign in, by the email of their Google account:

```sh
HOUSEHOLD_MEMBERS='["alex@example.com", "sam@example.com"]'
GOOGLE_CLIENT_ID=<the client's id>
GOOGLE_CLIENT_SECRET=<the client's secret>
```

Then deploy, and delete the file once it's done:

```bash
pnpm --filter @foyer/server run deploy --secrets-file .env.household
rm apps/server/.env.household
```

Open `https://foyer.<subdomain>.workers.dev` and sign in.

## 5. Deploy every change

So that every push to `main` deploys, connect your fork: in the dashboard, open the `foyer` Worker, then **Settings > Builds > Connect**, and choose:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Preview builds | Off |
| Root directory | The repository's root |
| Build command | None |
| Deploy command | `pnpm --filter @foyer/server run deploy` |

To take in later changes to Foyer, sync your fork on GitHub.

## 6. Put it on your devices

- **iPhone:** open the address in Safari, then **Share > Add to Home Screen**. Sign in from the icon.
- **Android:** open it in Chrome, and install it from Chrome's menu.
- **Computers:** open it in a browser.
- **iPad:** use the web app as on an iPhone, or install [the iPad app](apps/client/scripts/README.md) from a Mac.

Each person can then turn on **Google Calendar** in Settings. Foyer makes a calendar of its own in their account and keeps it in step.

## Optional

### Capture from an iPhone

A Shortcut adds a task to your Inbox from the Action Button or a widget. It needs a connection.

1. In Foyer, open **Settings > Shortcut** and choose **Make a key**. The key is shown once, and can only add to your Inbox.
2. In the Shortcuts app, make a Shortcut with these actions:
   1. **Ask for Input**, of type Text.
   2. **Get Contents of URL**, with the address from Settings, the method **POST**, a header `Authorization` with `Bearer ` and the key, and a JSON body with a text field `title` set to **Provided Input**.
   3. **Show Notification**, with **Contents of URL**. It says `{}` when the task was added, and otherwise why it wasn't.
3. Choose it for the Action Button in the iPhone's settings, or add it as a widget.

### Connect AI apps and a terminal

Both act as you: they see and change what you can, but for a few things that take a person, such as sharing a space. **Settings > Connected apps** shows what each one did, with Undo, and removes it.

- **An AI app,** through [the MCP server](apps/server/src/connector/README.md):
  1. In the app, add an MCP server, which some call a connector, with the address `https://foyer.<subdomain>.workers.dev/mcp`.
  2. If the app opens Foyer to sign in, say yes there. If it can't, choose **Make a key** in **Settings > Connected apps**, and have the app send it as the header `Authorization: Bearer <key>`.
  3. Let it always use `look` and `help`, which only read, and keep it asking before `change`.
- **A terminal,** with [the command line](apps/cli/README.md) and Node 22 or newer:

  ```bash
  npm install -g https://foyer.<subdomain>.workers.dev/cli.tgz
  foyer auth login
  ```

### See how much of the free plan you use

**Settings > Usage** needs a Cloudflare token to read the account's numbers. In the dashboard, under **Manage account > Account API tokens**, create one with only the permission **Account Analytics: Read**. Then set it, and the account's id from the Workers & Pages page:

```bash
pnpm --filter @foyer/server exec wrangler secret put CLOUDFLARE_ANALYTICS_TOKEN
pnpm --filter @foyer/server exec wrangler secret put CLOUDFLARE_ACCOUNT_ID
```

## Look after it

- **To add or remove someone,** set the whole list again with `pnpm --filter @foyer/server exec wrangler secret put HOUSEHOLD_MEMBERS`. It takes effect at once. Whoever is taken off is signed out, and what they made stays. If the list isn't valid, everyone's Foyer works as if it were offline until you correct it.
- **If something goes wrong,** you can roll the household back to any moment in the last 30 days, or load one of its last 4 weekly copies, as [Copies and restoring](apps/server/README.md#copies-and-restoring) says.
- **If you change the code,** you can try a branch on a [preview](apps/server/README.md#previewing-a-branch) first.

## On other infrastructure

The local backend already runs without Cloudflare, on `workerd`, its open-source runtime. To move Foyer elsewhere for good, these are the parts to replace, all in `apps/server`:

| Foyer uses | For | In | A replacement needs |
| --- | --- | --- | --- |
| A Worker | Answering every request | `src/index.ts` | A server that takes a web `Request` and gives a `Response` |
| A Durable Object with SQLite | The household's store | `src/documents.ts`, found by `src/households.ts` | One process that owns one SQLite database, read and written synchronously, with transactions |
| Its WebSockets | Sync | `src/live.ts` | WebSockets, each with a little data attached |
| Its alarm | Google Calendar, copies, search and cleaning up | `alarm` in `src/documents.ts` | A timer that survives a restart |
| Its point-in-time recovery | Rolling back | `src/rollback.ts` | Snapshots of the database, or only the weekly copies |
| R2 | The weekly copies | `src/backups.ts`, `src/load-copy.ts` | Any store of files. The code uses R2's bucket methods |
| Workers AI | Search by meaning, and words in pictures | `src/search/models.ts` | The same two models, or others with everything indexed again. Without any, search finds only words |
| Static assets | The web app's files and the command line | `src/web-app.ts`, `src/command-line.ts` | A folder of files, served from the same address as the backend |
| Cloudflare's analytics | Usage, in Settings | `src/usage.ts` | Nothing: without it, Settings leaves those numbers out |

Settings and secrets come from `env` in `cloudflare:workers`, and `wrangler.jsonc` names them all. The app needs no change: the web app calls the address it's served from, and the iPad app the one it's built with.

Two things have to hold anywhere: the web app and the backend share one address, since a cookie signs people in, and only one process writes to the household at a time.
