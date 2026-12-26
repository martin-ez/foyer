# Agent instructions

Foyer is a household planner for tasks, calendar and notes that feels like paper. The [README](README.md) says how it's put together and how to run it, and each folder's README how that part works. Read `apps/client/AGENTS.md` before changing the app.

**Setting Foyer up for a household?** Follow [SETUP.md](SETUP.md).

## How Foyer is documented

- **`AGENTS.md`** files hold the rules for building Foyer. Change them only when how it's built changes.
- **A folder's `README.md`** says how that part works and how to run it, in few words, and links the decision that says why. Put what someone needs to know beside the code it's about, never in a folder of documents.
- **`decisions/`** says why, and what was turned down.
- **Docstrings** say what the code does. No document repeats them.
- **State facts:** what Foyer does, and the principle or reason behind it, never who chose it or who wanted it. Anyone can run Foyer, change it and decide for themselves.
- **Link only what everyone can open.** Only `AGENTS.md` files name private material, such as the design's boards.

## How Foyer is built

- **Everything is a document.** Tasks, events and notes are one kind of thing, as `decisions/what-is-an-item.md` says.
- **Views follow the design.** Its principles are in [the design's README](apps/client/src/design/README.md). Every view is drawn on the boards of the [redesign](https://claude.ai/artifact/S7NPiDMmStoxUHGrmK6cEu), which are private, so only agents with access can open them, with the Artifact tool. Its `project/canvas.json` gives each board's file with its title and page, such as `project/TodayPhone.dc.html` for Today on a phone. The [rules in words](https://claude.ai/artifact/P6y1MHPMvfV3vpBiuD9wmQ), private too, go with the boards, which are right where the two differ. Without access, follow the principles and the views that are there. Where neither shows something a view needs, choose it in their style, and say so in the pull request.
- **What's stored, sent or synced is agreed before it's built,** as it's the hardest part to change later. Before building anything that adds to the data model or departs from it, or whose design shapes it, such as how people see each other's writing, set that part out on its issue and wait for a review: the messages and fields, what's stored where, the ids, who can see it, and how it connects to what exists. Today's model is in the [contracts](packages/shared/README.md#the-contracts) and `decisions/`, and [described as a whole](https://claude.ai/artifact/6FZYDeDHqdwRp48awwdgR9) in a private document.
- **No code names.** Don't use code names, such as lettered options or nicknames for designs, in code, documents, issues or milestones. Say what the thing is.

## Checking your work

Check a change yourself before asking for review:

- **Every change:** `pnpm check` and `pnpm test`.
- **A change to the app, or to what the backend answers it:** look at what it does in the running web app, in an iPad's and a phone's viewport, and at how it looks against its boards. Then run the checks that fit it, from the table in [`apps/client/README.md`](apps/client/README.md#check-it). Run only the web checks of the flows your change could break.
- **A change to code only the iPad runs:** run `check-ios-simulator` when you're on a Mac. Without one, start the iPad app workflow only when you think it could find something the other checks can't, since it takes about 40 minutes.

Then share it:

- **Screenshots:** only those that show what the change does, in a comment on the pull request that says what was checked, as [Sharing screenshots](apps/client/web-checks/README.md#sharing-screenshots) explains. On the `screenshots` branch, push only to your own pull request's folder, `pr-<number>/`, or to `design/` for pictures of the boards that issues link to.
- **The running app:** in a cloud session, when someone asks to look, or a change is ready to look at, tell the app you run in that the web app is on port 8787.

## Signing in

Locally, sign in without Google at `http://localhost:8787/auth/dev?email=you@example.com`. Never ask anyone to sign in with Google for you.

## Previewing a branch

Only when you're asked to: add the `preview` label to its pull request, or `preview: copy` to load the household's latest copy too, as [the backend's README](apps/server/README.md#previewing-a-branch) says. Never run the `preview` script in a cloud session: Cloudflare refuses its upload, after the old preview is already deleted.

## In a cloud session

- **The dependencies are installed** and `.dev.vars` is there, so you can start right away. Keep the servers running between commands, with their output in files:

  ```bash
  nohup pnpm --filter @foyer/server dev > /tmp/foyer-server.log 2>&1 &
  nohup pnpm --filter @foyer/client web > /tmp/foyer-web.log 2>&1 &
  ```

- **Run all the web checks, or the motion checks, in the background.** They take as long as a command may run in the foreground.
- **Wrangler, and the logs of the household's builds, need a Cloudflare token.** Ask for one through the environment's credential form, for `api.cloudflare.com`, never in the chat, and run Wrangler with `CLOUDFLARE_API_TOKEN=placeholder`. It has to be a user token, made under **My Profile > API Tokens**, since an account token can't read the builds. It needs these permissions:
  - Workers Builds Configuration: Read
  - Workers Scripts: Edit
  - Account Settings: Read
  - User Details: Read
  - Memberships: Read
- **`CLOUDFLARE_ACCOUNT_ID`:** if it isn't set, propose adding it to the environment's variables. It isn't secret, but keep it out of the repository, along with the account's `workers.dev` subdomain.
