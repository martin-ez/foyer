# Agent instructions

Foyer is a household planner for tasks, calendar and notes that feels like paper. The README explains the project and how to run it, and `docs/development.md` how to work on it. Read `apps/client/AGENTS.md` before changing the app.

## How Foyer is built for now

- **Views follow the design.** The owner has designed how Foyer looks and how people move through it, on the boards of the [Foyer design](https://claude.ai/artifact/AnfyRSz4KZzgGi9LPSuANa), which is private to the owner: read them with the Artifact tool. The Design system page holds the foundations, pages, items and controls; the Layouts page, the five layouts every view uses; the Views page, each view on a phone, an iPad and a desktop; and the Navigation page, how the views connect. Build a view as its boards show it, with the colours, type, depth and sizes in `apps/client/src/design/`, never values of its own. Views not yet rebuilt from the boards are still wireframes. Where the boards don't show something a view needs, choose it yourself, in the boards' style, and say so in the pull request.
- **The owner decides experience that shapes data or sync.** Ask before building anything whose design decides what is stored, sent or synced, above all how presence and live multiplayer are shown.
- **The data model grows one issue at a time.** Before building anything that adds or changes stored data or a contract, set out that part on its issue and wait for the owner's review. Cover the messages and fields, what's stored where, the ids, who can see it, and how it connects to what exists.
- **No code names.** Don't use code names, such as lettered options or nicknames for designs, in code, documents, issues or milestones. Say what the thing is.

## Checking your work

Check a change yourself before asking for review, with the checks that fit it, as `docs/development.md` explains:

- **Every change:** `pnpm check` and `pnpm test`.
- **A change to the app, or to what the backend answers it:** the web checks the change touches, by their files' names, such as `pnpm --filter @foyer/client check-web capture tasks`, which opens the web app, signs in and takes screenshots, in an iPad's and a phone's viewport. When the change adds or changes something people do in the app, also check that, in `apps/client/web-checks/`. Views follow the design, so check how a view looks against its boards as well as what it does. Don't run all the web checks yourself: CI runs them on every pull request, and `pnpm --filter @foyer/client web-checks-results` prints how they did. A check that fails there on something your change doesn't touch may already be known: search the open issues for its name before rerunning it or filing it.
- **A change to how the web app is built, loaded or served,** such as its export, how it loads a view's files, or how the Worker serves them: `pnpm --filter @foyer/client check-web-export`, which checks the web app as deploys export and serve it, including a deploy under an open tab.
- **A change to the app's code, its dependencies or `app.json`:** `pnpm --filter @foyer/client check-ios-bundle`, the closest a cloud session gets to the iPad.
- **A change to code only the iPad app runs,** such as the Keychain or the Pencil, **when you're on a Mac:** `pnpm --filter @foyer/client check-ios-simulator`, which opens the iPad app on the simulator, signs in and takes screenshots. When the change adds or changes something people do on the iPad, also check that, in `apps/client/ios-checks/`. Cloud sessions can't run it, since it needs macOS.

Share what you checked:

- **Screenshots:** share only the ones that show what the change does. You may push them to the `screenshots` branch, only in your own pull request's folder, `pr-<number>/`, or, for pictures of the design boards that issues link to, in its `design/` folder. Then comment on the pull request with the images and what was checked, as `docs/development.md` explains. A workflow deletes the folder once the pull request is merged or closed.
- **The running app:** in a cloud session, when the owner asks to look, or a change is ready to look at, tell the Claude app that the web app is on port 8787, so the owner can open it from there.

## Signing in

Locally, sign in without Google at `http://localhost:8787/auth/dev?email=…`, with an email from `HOUSEHOLD_MEMBERS` in `apps/server/.dev.vars`, as `docs/development.md` explains. Never ask the owner to sign in with Google for you.

## Previewing a branch

Start the preview only when the owner asks. `pnpm --filter @foyer/server preview` deploys your checkout to the preview, replacing whatever was there, and prints its address. Post the address on the branch's pull request.

Wrangler needs a Cloudflare token and the account id:

- **Token:** in a cloud session, ask the owner for a Cloudflare token through the cloud environment's credential form, for `api.cloudflare.com`. Never ask for it in the chat. Then run the script with `CLOUDFLARE_API_TOKEN=placeholder`: the session's proxy replaces it with the saved token.
- **Account id:** if `CLOUDFLARE_ACCOUNT_ID` isn't set, propose adding it to the cloud environment's variables. It isn't secret, but keep it out of the repository, along with the account's `workers.dev` subdomain.
