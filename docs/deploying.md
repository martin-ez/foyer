# Deploying

The household's Foyer runs on Cloudflare, at `https://foyer.<subdomain>.workers.dev`, where `<subdomain>` is the Cloudflare account's `workers.dev` subdomain. One Worker serves both the web app and the backend there. Cloudflare's Workers Builds deploys it on every push to `main`, whether or not CI passed. Its settings live in the Worker's settings in the Cloudflare dashboard:

- **Worker name:** `foyer`, the name in `apps/server/wrangler.jsonc`.
- **Production branch:** `main`.
- **Root directory:** the repository root.
- **Build command:** none. Builds install the dependencies first, with the Node version in `.nvmrc` and the pnpm version in `package.json`. Installing them also downloads the Node version that `package.json` pins, which the deploy command runs on, and generates the TypeScript for the contracts.
- **Deploy command:** `pnpm --filter @foyer/server run deploy`.
- **Preview builds:** off. They would build every pushed branch as its own preview.
- **Build cache:** on.

To change what a build does, change the `deploy` script rather than the dashboard, so the change goes through a pull request.

## First setup

A Cloudflare account that never ran Foyer needs these, in this order. The first build fails, and passes once it's retried at the end:

1. **Turn on R2 and create the `foyer-backups` bucket,** as [Backups](#backups) says.
2. **Create the Google OAuth client,** with the first two steps of [Google sign-in](#google-sign-in).
3. **Import the repository.** In the Cloudflare dashboard, under Workers & Pages, select Create application, then GitHub and the repository, and give it the settings above. This creates the Worker and starts a build at once, which fails because the Worker has no secrets yet.
4. **Set the three secrets that deploys need,** `HOUSEHOLD_MEMBERS`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in the Worker's settings, under Variables and Secrets. [Who can sign in](#who-can-sign-in) says what the first one holds. Choose the type Secret for each, since the dashboard adds a plain-text variable by default. A variable doesn't work, even for the client's id, which isn't secret: the build still fails because the secret is missing, and each deploy replaces the Worker's variables with those in `wrangler.jsonc`. If one is already there as a variable, delete it first.
5. **Retry the build.** In the Worker's Deployments tab, open the build history, and select Retry build from the failed build's menu.

Google Calendar, Usage and the preview each need a little more, which their sections below explain.

## The web app

The `deploy` and `preview` scripts first export the web app with Expo, into `apps/client/dist`, and the Worker deploys it as its static assets:

- **The app's files,** such as its JavaScript and `canvaskit.wasm`, are served without running the Worker, so they don't count against its daily requests.
- **Every other request runs the Worker.** It answers its own routes first: the calls in the contracts, and sign-in under `/auth/`. Any other address gets the app's `index.html`, and the app shows the page for that address. A missing file, such as a script from an older deploy, is not found rather than answered with the page. A tab opened before a deploy, in a browser that doesn't keep the app's files, asks for such files when it first opens a view: the app then reloads itself to get the new version, once nothing is left unsaved, or says it's offline when the server doesn't answer. Cloudflare can keep an older deploy's files reachable, but only through rules on a domain of your own, which don't run on `workers.dev`.
- **Each device keeps the app's files** with a service worker, `sw.js`, which `export-web` writes into the export with the list of its files and a hash of each (`apps/client/scripts/write-service-worker.mjs`, from `apps/client/service-worker.js`). The app opens from them without waiting on the network. At each open, and each time the app comes back into sight, the browser looks for a newer `sw.js` in the background. A new deploy's worker downloads only the files that changed, four at a time, and takes over once it has them all. The app then reloads into it the next time it's out of sight, unless something holds the reload (`apps/client/src/shell/reload-holds.ts`): an open sheet or layer, a field being typed in, or unsaved changes. Otherwise the next open uses it. Until then, the page keeps opening its views from the version before's files, which stay kept until the deploy after.

The local backend never serves the export: it forwards pages to Expo's development server, as [Development](development.md) explains. It answers `/sw.js` itself, with a worker that removes an export's, so a browser that tried an export at its address reloads into the development server's app at its next open.

## Who can sign in

The Worker lets in the emails listed in its `HOUSEHOLD_MEMBERS` secret, a JSON list such as `["alex@example.com", "sam@example.com"]`. Set it in the Worker's settings in the Cloudflare dashboard, or with `pnpm --filter @foyer/server exec wrangler secret put HOUSEHOLD_MEMBERS`. A change takes effect at once, with no deploy. Deploys fail until it's set, and a list that isn't valid lets nobody in.

## Google sign-in

People sign in with Google, through a Google OAuth client the Worker holds in two secrets, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Deploys fail until both are set. To create the client:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and set up its OAuth consent screen. While the app is in testing, add the household's Google accounts as test users. Before anyone connects Google Calendar, publish it as the next section says.
2. Create an OAuth client of type "Web application". Add the callback address of each environment as an authorized redirect URI:
   - `http://localhost:8787/auth/google/callback`, for the local backend;
   - `https://foyer.<subdomain>.workers.dev/auth/google/callback`, for the household's Worker;
   - `https://preview-foyer.<subdomain>.workers.dev/auth/google/callback`, for the preview.
3. Set the client's id and secret in three places:
   - on the household's Worker, in its settings in the Cloudflare dashboard, or with `pnpm --filter @foyer/server exec wrangler secret put GOOGLE_CLIENT_ID`, then the same for `GOOGLE_CLIENT_SECRET`;
   - in the previews' base configuration, as the next section shows;
   - in `apps/server/.dev.vars`, for the local backend.

## Google Calendar

Each member connects their own Google account from the account menu, and the household then keeps a Google calendar for each of their spaces, as [the decision](../decisions/where-do-calendar-events-live.md) says. Connecting uses the same OAuth client and the same callback address as signing in, so it needs no new secret or redirect URI. It asks for `https://www.googleapis.com/auth/calendar.app.created`: access to the calendars Foyer creates, and nothing else in the person's account. Only a member who chooses to show their other calendars is also asked for `.../auth/calendar.calendarlist.readonly` and `.../auth/calendar.events.readonly`, to read them. In the Google Cloud project behind `GOOGLE_CLIENT_ID`:

1. Enable the Google Calendar API, under APIs & Services.
2. Add the `.../auth/calendar.app.created`, `.../auth/calendar.calendarlist.readonly` and `.../auth/calendar.events.readonly` scopes to the consent screen's data access.
3. Publish the app "In production", without asking Google to verify it. In testing, Google stops accepting its access after 7 days. Unverified, Google shows a "Google hasn't verified this app" screen when someone connects, which they continue past.

The new app keeps one Foyer calendar for each person instead, as [its own decision](../decisions/how-does-the-new-app-keep-google-calendar-in-step.md) says, with the same client, callback address and permissions, all asked for at once. A household can turn it on once the last step of [the switch](switching.md#on-the-day) has.

Until these are done, connecting fails and says so in the app. The household tries Google again later when it can't reach it, and a member whose access Google stops accepting is asked to reconnect.

## Usage

Usage, in the account menu, shows how much of Cloudflare's free plan the account uses, as [the decision](../decisions/how-does-foyer-show-its-use-of-the-free-plan.md) says. The real-time updates come from the household itself. The rest come from Cloudflare's GraphQL Analytics API, which the Worker reads with two optional secrets. Without them, Usage says those numbers aren't available. The new app shows the same numbers in its Settings, read the same way.

- **`CLOUDFLARE_ANALYTICS_TOKEN`:** in the Cloudflare dashboard, under Manage account and then Account API tokens, create a token with a custom template and only the "Account Analytics: Read" permission, for the account Foyer runs on.
- **`CLOUDFLARE_ACCOUNT_ID`:** the account's id, shown on the dashboard's Workers & Pages overview.

Set both on the household's Worker, in its settings in the Cloudflare dashboard, or with `pnpm --filter @foyer/server exec wrangler secret put CLOUDFLARE_ANALYTICS_TOKEN`, then the same for `CLOUDFLARE_ACCOUNT_ID`. Set them in the previews' base configuration too, as the next section shows, for the preview to show them. Locally, `apps/server/.dev.vars` can set them, and the local backend then reads the account's numbers.

In a cloud session, the local backend can't read them even with both set, because the local Workers runtime doesn't send its requests through the session's proxy. Usage then shows only the real-time updates. To try the query in `apps/server/src/usage.ts` there, send it with `curl`, which goes through the proxy.

The numbers are the whole account's, the preview's included, since the free plan's limits are. Usage shows the preview's part apart: from the Worker's requests marked as the preview's, and from the Durable Object namespaces that served the preview in the last month. The new app doesn't.

## Backups

The household can be rolled back to any moment in the last 30 days, as [the decision](../decisions/how-is-the-households-data-backed-up.md) says, which needs nothing set up. It's also copied every week to an R2 bucket, pictures included. Deploys fail unless the bucket exists. To create it, once for a Cloudflare account:

1. In the Cloudflare dashboard, open R2 Object Storage and turn R2 on. It may ask for a payment method, though R2 stays free up to 10 GB of storage a month.
2. Create a bucket named `foyer-backups`, in the dashboard or with `pnpm --filter @foyer/server exec wrangler r2 bucket create foyer-backups`. Leave it private: nothing in it is ever served.

Today's app and the new one each have a store. Today's is always copied, to the top of the bucket. The new one is copied only once the household [has switched](switching.md) to it, from the next night on, to the bucket's `documents/` folder. Each keeps its own last 4 copies.

[A copy can also be made at any time](switching.md#on-the-day), of the store the household uses. Its name has a number when that day has a copy already, such as `2027-01-10-2`.

The preview makes no copies, and only reads the household's, to [load one](#previewing-a-branch). The local backend and the backend's tests have buckets of their own, which Wrangler keeps on the computer.

### Restoring

Only the owner restores, from the command line, never from the app. A restore is all or nothing: everything after that moment is lost for everyone, and open apps download the household again. The store restored is always the one the household uses: today's until the switch to the new app, and the new app's from then on. The script says which before it restores anything.

1. Set a `RESTORE_TOKEN` secret on the household's Worker, a long random value such as one from `openssl rand -base64 32`, in its settings in the Cloudflare dashboard, or with `pnpm --filter @foyer/server exec wrangler secret put RESTORE_TOKEN`. Without it, the Worker refuses every restore. Delete it again afterwards if you like.
2. Set `FOYER_BACKEND_URL` to the household's address, `https://foyer.<subdomain>.workers.dev`, and `RESTORE_TOKEN` to the same value, in your shell.
3. Run one of:
   - `pnpm --filter @foyer/server restore --at 2026-12-08T21:30:00Z` to roll back to that moment, in the last 30 days. A time without `Z` or an offset is your computer's local time. It prints how to undo the rollback, by rolling back to just before it. The new app's store can only go back to a moment since the switch.
   - `pnpm --filter @foyer/server restore --copy 2026-12-06` to load the weekly copy that started that day, in UTC, or `--copy latest` for the newest. The new app's copies have their folder in their names, such as `--copy documents/2027-01-17`. Copies older than 30 days, or a deleted household, can only come back this way. The copy holds no Google tokens, so every member connects Google again afterwards, from the account menu. Foyer then finds its calendars and events in Google where they were. The copies are listed in the bucket in the Cloudflare dashboard, and the script lists them when it's asked for one that isn't there.

Once members connect Google again, what was done since the restored moment to events in Foyer's calendars comes back from Google, deletions included (#1130).

If the new app is restored to before the switch's last step, which turned on Google Calendar, take [that step](switching.md#on-the-day) again. Each person then gets a second calendar called Foyer, and deletes the older one by hand.

To bring back a household that was deleted after it switched to the new app, first switch the empty one: sign in, then take the [steps from the freeze to the switch](switching.md#on-the-day). Then load the copy, which replaces everything, and sign in again.

To try loading a copy into the local household, set `RESTORE_TOKEN` in `apps/server/.dev.vars`, start the local backend again, and set `FOYER_BACKEND_URL` to `http://localhost:8787`. The local household copies itself every week too, but it can't roll back to a moment: the local Workers runtime doesn't support it.

The script asks before restoring; `--yes` skips the question. While a copy loads, the household refuses to sync and answers calls with an error, and nobody is signed out.

## Previewing a branch

There are two ways to deploy a branch to the preview, at `https://preview-foyer.<subdomain>.workers.dev`:

- **From its pull request:** add the `preview` label. The Preview workflow deploys the branch, comments with the address and removes the label, so adding it again deploys again. The `preview: copy` label also loads the household's latest weekly copy, and the `preview: converted copy` label then [converts it](#converting-to-the-new-app) into the new app's store.
- **From your computer:** run `pnpm --filter @foyer/server preview`, which deploys the current checkout. With `--copy latest`, or `--copy 2026-12-06`, it also loads that weekly copy, and with `--convert` too, it converts it. These are only ever today's store's copies, also after the switch (#1131).

Both delete the preview first, so it starts with empty data unless a copy is loaded. There is one preview at a time, and previewing another branch replaces it. The preview has its own Durable Objects, so it never touches the household's data. A browser that opened the preview before keeps that version's files, so its first open after a new preview still shows the branch before: open it again for the new one.

With a copy loaded, the preview holds the household's real data, open only to the emails in its `HOUSEHOLD_MEMBERS`. The copy knows the household's own Google calendars, and connected to Google, the preview would write to them:

- **The new app** doesn't connect Google Calendar on such a preview, and Settings says why. The script deploys it with `HOLDS_COPY` on, which tells the backend, and a preview deployed without a copy refuses to load one.
- **Today's app** still can, so don't connect Google Calendar in it there.

On a preview with a made-up household, connect only a spare Google account. The preview and the household's Worker share one Google client, and Google [ends all of an account's access to it at once](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke). So disconnecting your own account on the preview also ends the household's connection to it, until you connect it again in the household's Foyer.

On your computer, sign in to Cloudflare once with `pnpm --filter @foyer/server exec wrangler login`. The workflow uses two secrets of the GitHub repository, under Settings, then Secrets and variables, then Actions:

- **`CLOUDFLARE_API_TOKEN`:** in the Cloudflare dashboard, under Manage account and then Account API tokens, create a token from the "Edit Cloudflare Workers" template, for the account Foyer runs on. It can change the household's Worker too, so keep it only there. Pull requests from forks never get it.
- **`CLOUDFLARE_ACCOUNT_ID`:** the account's id, shown on the dashboard's Workers & Pages overview.

The preview takes its secrets, `HOUSEHOLD_MEMBERS`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and Usage's optional `CLOUDFLARE_ANALYTICS_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, from the previews' base configuration, set with `pnpm --filter @foyer/server exec wrangler preview base-config secret put <NAME>`. The script checks the first three before it deletes or deploys anything, and names any that are missing.

## A Cloudflare token for agents

Agents in cloud sessions use a Cloudflare token to read the logs of the household's builds, and to run Wrangler's commands, such as listing the previews' secrets. It's saved in the cloud environment's credentials, for `api.cloudflare.com`.

It has to be a user token. In the Cloudflare dashboard, under My Profile and then API Tokens, create a custom token for the account Foyer runs on. With an account token, from Manage account, Wrangler works but the logs don't: [Cloudflare's builds API](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/) answers "Invalid token". Give it these permissions:

- **Workers Builds Configuration: Read,** for the builds and their logs.
- **Workers Scripts: Edit,** for Wrangler's commands, and for the Worker's tag, which the builds API asks for instead of its name. It can change the household's Worker too.
- **Account Settings: Read, User Details: Read and Memberships: Read,** for Wrangler to find the account and who the token belongs to.

No token lets a cloud session deploy the preview itself, so agents use the pull request's [labels](#previewing-a-branch) for that.

## Converting to the new app

The [new app](../decisions/how-is-foyer-being-rebuilt-around-documents.md) has a store of its own, beside today's. Converting fills it with everything today's store holds, in place of what it held before, then checks one against the other. It only reads today's store, and Google Calendar for the rules of repeating events, so it can run again and again.

To try it on the household's data without touching the household, preview a branch with the `preview: converted copy` label, as [above](#previewing-a-branch). A copy holds no Google tokens, so there every repeating event stays as separate events, and the report names each. Converting writes every row again, which counts towards the free plan's 100,000 rows written a day, and it stores every picture a second time, which counts towards the plan's storage. The preview shares both with the household.

To convert any other household, such as the local one:

1. Set `RESTORE_TOKEN` and `FOYER_BACKEND_URL`, as for [restoring](#restoring).
2. Run `pnpm --filter @foyer/server convert`. It prints whether each check passed, and fails if any didn't. What was on calendar pages goes in the first shared space, or in the one that `--calendar-pages "Home"` names. The script asks before converting; `--yes` skips the question.
3. Sign in, and open `/conversion.html` on the same address for the report. It says why each check failed, what became of everything, and what to look at before the switch, such as the untitled notes that hold only drawings, with a button to save each as a picture. Each member's report has the words only of what they can see.

While a conversion runs, the new app can't sync. If something changes in today's Foyer meanwhile, the script stops and says to convert again, and the new app stays out of reach until a conversion finishes.

[Switching to the new app](switching.md) has the steps for the day the household moves to it, and for going back. Once it has switched, the backend refuses to convert, which would replace everything written since.

## Which backend an app build calls

The web app calls the backend at the address it's served from. The iPad app calls the backend that `EXPO_PUBLIC_BACKEND_URL` names when the app is built, and the local backend when it's unset. To build the iPad app for the household, set it to the household's address, for example in `apps/client/.env.local`, which git ignores, as [Installing](installing.md) explains. A development build can point at the preview the same way. On the household's iPad, install the preview's app with [`ipad trial`](installing.md#the-trial-week) instead, which keeps what's done there apart from the household's.
