# Web checks

Playwright checks of the whole web app, in an iPad's and a phone's viewport, one `*.check.ts` file for each part of the app.

```bash
pnpm --filter @foyer/client check-web writing moving
```

This runs the checks in the files with those names, in a few minutes. All of them take about 10. They start Expo's development server, or reuse yours, and a backend of their own at `http://localhost:8788`, so the household you try the app in stays as it was. [The app's README](../README.md#check-it) says what to do when a port is taken.

## When to run one

When your change could break a flow in a way unit tests can't see: what another device sees after a change, working offline, gestures, moving between views, or what differs between an iPad and a phone. Search the checks for the words of the flow, such as `grep -n "drag" apps/client/web-checks/*.check.ts`, and run only what you find.

Logic belongs in a unit test, and how a view looks needs a look at the view.

## When one fails

- **Your change meant to change its flow:** update the check, or delete it if the flow is gone.
- **Your change doesn't touch it:** look for its name in the open issues, file it if it isn't there, and carry on. Don't rerun it until it passes.

A failed check keeps a screenshot in `results/`, which the next run empties. To see each step it took, run it with `--trace retain-on-failure`, then from `apps/client`:

```bash
pnpm exec playwright trace open web-checks/results/<check>/trace.zip
pnpm exec playwright trace actions
pnpm exec playwright trace snapshot <step> --phase before
```

What comes after `check-web` goes to `playwright test`, such as `--grep "Google Calendar"` or `--last-failed`. Name files before `--project ipad`, which takes every word after it.

## Writing one

Add one only for a flow that's easy to break unnoticed and hard to confirm another way. Each is code to keep up to date.

- **Every check has a household of its own,** which starts empty. `openApp` from `app.ts` signs in and fills it with made-up pages. `signIn` from `sign-in.ts` signs in without them, or as a second person.
- **Tag it for the screens it's about:** `oneViewport` when the screen makes no difference, such as how a change syncs, and `onlyWide` or `onlyPhone` for what only one does.
- **Another device** is a page in a browser context of its own. If what it shows comes late, that's a bug to file, not a time to wait out.
- **Find things by role and text,** as a person would, never by structure or style.
- **Wait for what shows it's done,** with `expect` or `expect.poll` and short `intervals`, never for a fixed time. After a move, wait with `untilNothingMoves` before you measure or touch.
- **Catch something on its way by one position,** not a number of frames, since a busy computer draws fewer.
- **Look for a helper before writing one:** `app.ts`, `days.ts`, `week.ts`, `fingers.ts`, `photos.ts` and `touch-keyboard.ts`. `hold` waits until the app has taken hold of something, and `moveCaretTo` works on a Mac too, unlike `Control+Home`.
- **`window.foyerDocuments`,** which only development builds have, reaches the device's sync and signs out.

## Export checks

`check-web` runs the app on Expo's server, which serves files differently from a deploy. The checks in `web-export-checks/` run against the web app as deploys export and serve it, with its service worker:

```bash
pnpm --filter @foyer/client check-web-export
```

Each first deploys the version it needs with `deploy` from `versions.ts`: `current`, or `earlier`, the same app with every file under another name. Deploying `current` under a tab opened on `earlier` stands in for a deploy under an open tab. `kept-files.ts` follows the service worker from outside. `openApp` doesn't work here, as there's no `window.foyerDocuments`: use `signIn` and `addMadeUpPages`.

## Sharing screenshots

`saveScreenshot` from `screenshot.ts` saves what a check shows in `screenshots/`. To show some on a pull request, push them to its folder on the `screenshots` branch, which is never merged, from a worktree of its own:

```bash
git fetch origin screenshots
git worktree add --detach /tmp/foyer-screenshots FETCH_HEAD
mkdir -p /tmp/foyer-screenshots/pr-123
cp apps/client/web-checks/screenshots/today-*.png /tmp/foyer-screenshots/pr-123/
git -C /tmp/foyer-screenshots add pr-123
git -C /tmp/foyer-screenshots commit -m "Screenshots for pull request 123"
git -C /tmp/foyer-screenshots push origin HEAD:screenshots
git -C /tmp/foyer-screenshots rev-parse HEAD
git worktree remove /tmp/foyer-screenshots
```

Then comment with each image by that commit, such as `https://raw.githubusercontent.com/<owner>/foyer/<commit>/pr-123/today-ipad.png`, which goes on working once the Screenshots workflow deletes the folder of a closed pull request. They're public, so show only made-up data.
