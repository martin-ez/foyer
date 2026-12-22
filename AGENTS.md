# Agent instructions

Foyer is a household planner for tasks, calendar and notes that feels like paper. The README explains the project and how to run it, and `docs/development.md` how to work on it. Read `apps/client/AGENTS.md` before changing the app.

The `AGENTS.md` files hold the rules for building Foyer, not a description of it. Change them only when how Foyer is built changes, never to describe a feature: the design's boards say how it looks and behaves, `decisions/` says why, and the code says how.

## How Foyer is built for now

- **Views follow the design.** The owner has designed how Foyer looks and how people move through it, on the boards of the [Foyer design](https://claude.ai/artifact/AnfyRSz4KZzgGi9LPSuANa), which is private to the owner: read them with the Artifact tool. The Design system page holds the foundations, pages, items and controls; the Layouts page, the five layouts every view uses; the Views page, each view on a phone, an iPad and a desktop; and the Navigation page, how the views connect. To find a board, read the design's `project/canvas.json`, whose `boards` give each board's file with its title, as issues name it, and its page, then read that file: the Quick capture board is `project/Capture.dc.html`. Build a view as its boards show it, with the colours, type, depth and sizes in `apps/client/src/design/`, never values of its own. Views not yet rebuilt from the boards are still wireframes. Where the boards don't show something a view needs, choose it yourself, in the boards' style, and say so in the pull request.
- **The owner decides experience that shapes data or sync.** Ask before building anything whose design decides what is stored, sent or synced, above all how presence and live multiplayer are shown.
- **The data model grows one issue at a time.** Before building anything that adds or changes stored data or a contract, set out that part on its issue and wait for the owner's review. Cover the messages and fields, what's stored where, the ids, who can see it, and how it connects to what exists.
- **No code names.** Don't use code names, such as lettered options or nicknames for designs, in code, documents, issues or milestones. Say what the thing is.

## Checking your work

Check a change yourself before asking for review, with the checks that fit it, as `docs/development.md` explains:

- **Every change:** `pnpm check` and `pnpm test`.
- **A change to the app, or to what the backend answers it:** look at what it does in the running web app, in an iPad's and a phone's viewport. Views follow the design, so check how a view looks against its boards as well as what it does. The web checks in `apps/client/web-checks/` are a tool for this, not a requirement, and CI doesn't run them: run one only when it covers a flow your change could break, such as `pnpm --filter @foyer/client check-web capture`, as `apps/client/web-checks/README.md` explains.
- **A change to how something moves, or to what happens while it moves,** such as a slide, opening a layer or what a view renders as it turns: `pnpm --filter @foyer/client check-motion`, which fails a move that stutters past its budget. Add a move it doesn't measure yet to `apps/client/motion-checks/`, as its README explains.
- **A change to what the web app loads or does as it opens,** such as what it waits for before it shows or the files a view needs first: `pnpm --filter @foyer/client check-open`, compared against `main`, which reports how long the web app takes to open on a phone.
- **A change to how the web app is built, loaded or served,** such as its export, how it loads a view's files, or how the Worker serves them: `pnpm --filter @foyer/client check-web-export`, which checks the web app as deploys export and serve it, including a deploy under an open tab.
- **A change to the app's code, its dependencies or `app.json`:** `pnpm --filter @foyer/client check-ios-bundle`, the closest a cloud session gets to the iPad.
- **A change to code only the iPad app runs,** such as the Keychain or the Pencil, **when you're on a Mac:** `pnpm --filter @foyer/client check-ios-simulator`, which opens the iPad app on the simulator, signs in and takes screenshots. When the change adds or changes something people do on the iPad, also check that, in `apps/client/ios-checks/`. Cloud sessions can't run it, since it needs macOS.

Share what you checked:

- **Screenshots:** share only the ones that show what the change does. You may push them to the `screenshots` branch, only in your own pull request's folder, `pr-<number>/`, or, for pictures of the design boards that issues link to, in its `design/` folder. Then comment on the pull request with the images and what was checked, as `docs/development.md` explains. A workflow deletes the folder once the pull request is merged or closed.
- **The running app:** in a cloud session, when the owner asks to look, or a change is ready to look at, tell the Claude app that the web app is on port 8787, so the owner can open it from there.

## Signing in

Locally, sign in without Google at `http://localhost:8787/auth/dev?email=…`, with an email from `HOUSEHOLD_MEMBERS` in `apps/server/.dev.vars`, as `docs/development.md` explains. Never ask the owner to sign in with Google for you.

## Previewing a branch

Start the preview only when the owner asks. Add the `preview` label to the branch's pull request, or `preview: copy` to load the household's latest weekly copy too. The Preview workflow replaces whatever was on the preview, comments with its address and removes the label, as `docs/deploying.md` explains. A cloud session can't run the `preview` script itself: Cloudflare refuses its upload, after the old preview is already deleted.

For Wrangler's other commands, such as listing the previews' secrets, a cloud session needs a Cloudflare token and the account id:

- **Token:** in a cloud session, ask the owner for a Cloudflare token through the cloud environment's credential form, for `api.cloudflare.com`. Never ask for it in the chat. Then run Wrangler with `CLOUDFLARE_API_TOKEN=placeholder`: the session's proxy replaces it with the saved token.
- **Account id:** if `CLOUDFLARE_ACCOUNT_ID` isn't set, propose adding it to the cloud environment's variables. It isn't secret, but keep it out of the repository, along with the account's `workers.dev` subdomain.
