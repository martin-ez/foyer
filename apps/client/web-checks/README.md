# Web checks

Playwright checks of the whole web app, one `*.check.ts` file each, run by `pnpm --filter @foyer/client check-web` in an iPad's and a phone's viewport at once. [Development](../../../docs/development.md#checking-the-app) explains how they run, their backend, and how to read a trace in a terminal. Export checks, at the end, are their kin in `web-export-checks/`.

## When to run one

CI doesn't run the web checks, and no change needs them to pass: they're a tool, worth their few minutes only where they check what nothing else does. Run one when your change could break the flow it covers in a way the unit tests can't see: what another device sees after a change, working offline, gestures such as drags, swipes and pinches, moving between views, or what differs between the iPad's viewport and the phone's. Logic a unit test can cover needs a unit test instead, and how a view looks needs a look at the view against its boards.

Each file is named after the part of the app it checks, such as `writing`, `pictures` or `calendar`, and each check's name says what it does, such as "an item opens from its row, and Back returns to the same line and place". Search the checks for the words of the flow you changed, such as `grep -n "drag" apps/client/web-checks/*.check.ts`, and run only what you find, by file name or with `--grep "<name>"`. Don't run them all unless the change could break any of them: that takes about 10 minutes, as long as a command may run in a cloud session's foreground.

## When a check fails

If it fails because your change changed its flow on purpose, update the check, or delete it if the flow is gone, in the same pull request. If it fails on something your change doesn't touch, the check may be out of date or flaky: search the open issues for its name, file it if it isn't there, and carry on, rather than fix it on the spot or rerun it until it passes.

A run that's stopped can leave its backend running on port 8788, and the next run then fails at the start: stop it with `pkill -f -- '--port [8]788'`.

## Writing a check

Add one only for a flow that's easy to break unnoticed and hard to confirm any other way, such as a change reaching another device. Every check is code to keep up to date as the views change, so most changes add none.

- **Viewports:** a check whose behaviour doesn't depend on the screen, such as how a change syncs or what a form refuses, takes the tag `oneViewport` from `browser.ts` and runs in the iPad's only. One of layout, gestures or anything the phone does differently runs in both. A check of what only one of them does, such as columns or a swipe from a phone's edge, takes `onlyWide` or `onlyPhone`.
- **Opening the app:** `openApp` from `app.ts` signs in, opens Today and fills the check's own household with made-up pages, as **Settings > Add made-up pages** does. It gives the page's connection, with `goOffline` and `comeBack`.
- **Signing in** without the made-up pages, or as a second person: use `signIn` from `sign-in.ts`, as one of the members listed there, the only ones the checks' backend at `http://localhost:8788` lets in. It signs in to a household of the check's own, named by `checksHousehold()` after the check's id. A check that needs two people signs both in to the same household.
- **A check expects only what it made.** Its household starts empty, but for the members' Inboxes and the Budget, and nothing else changes it. A check that depends on a date, such as a week some weeks ahead, works whichever month that week falls in.
- **Another device** is a page in a browser context of its own, signed in to the same household. If what it shows after a change times out, look at the check's trace, kept with `--trace retain-on-failure`: a long delay is a bug to file, not a timing to wait out.
- **Waiting for a change to be saved:** wait on what shows it, with Playwright's own `expect`, or with `expect.poll` and short, even `intervals`, such as `[100]`. Its usual intervals grow to a second, so each wait can lose up to that long.
- **Something moving,** such as an item's name on its way to its page: record until it has arrived and ask for one position on the way, not a number of frames: a busy machine draws fewer.
- **After a move:** expect what the move brings, such as the new page's title, then wait with `untilNothingMoves` from `app.ts` before measuring or touching anything. Scroll to a row before recording a move that starts from it, since a tap scrolls to it first.
- **Finding things:** by role and text, as a person would, such as `getByRole("button", { name: "Sign out" })`, never by the page's structure or styles, which change as views follow the design.
- **Screenshots:** save what a check shows with `saveScreenshot` from `screenshot.ts`, into `screenshots/`.
- Code that runs only on the iPad, such as a file with a `.web.ts` sibling, never runs in these checks.

## Moving around in a check

The helpers are beside the checks: `app.ts` (opening the app, moving around, writing, and a finger and a mouse), `days.ts` (days in words), `week.ts` (the Calendar's week), `fingers.ts` (holding and dragging), `photos.ts` (pictures) and `touch-keyboard.ts` (a phone's keyboard over the page). Look for one there before writing your own. What's easy to get wrong:

- `goTo` goes to a place by the menu, which `openMenu` opens where it isn't beside the pages.
- With columns, as in the iPad's viewport, several pages are open side by side. `pageOf` finds the one with a name, and `titleOf` and `rowOf` what's on the page someone is on.
- To hold something with a finger, use `hold` from `fingers.ts`, which waits until the app has taken hold of it. A fixed wait is too short on a busy computer.
- Where a line's words are, a tap puts the caret in them: use `tapIn`, and `stopTyping` to put it away. `moveCaretTo` moves it to the start or the end of a line: `Control+Home` and `Control+End` don't on a Mac. What's typed is in a field, which `fieldOf` finds by its words.

## Hooks in development builds

`window.foyerDocuments.sync` is the device's sync itself (`src/sync/sync.ts`): its `state` says what the app shows, and `make` and `write` do what a person would. `window.foyerDocuments.signOut()` signs out. Production builds have neither.

## Export checks

Playwright checks in `web-export-checks/`, run by `check-web-export` against the web app as deploys export it, served by a backend of their own at `http://localhost:8789` without Expo's server. Each check first deploys the version it needs with `deploy` from `web-export-checks/versions.ts`: `current`, the app as it is, or `earlier`, the same app exported without minifying, so every file has another name. Deploying `current` under a tab opened on `earlier` stands in for a deploy under an open tab. They use the web checks' helpers, such as `signIn` and `saveScreenshot`, but none that need `window.foyerDocuments`, such as `openApp`, which waits on it: they sign in and call `addMadeUpPages` instead.

Each export has its service worker, which keeps the app's files on the device. `web-export-checks/kept-files.ts` follows it from outside: `countTakeovers` counts the versions that take over a page with their kept files, `takenOver` waits for them, `outOfSight` and `backIntoSight` stand in for switching away from the app and back, and `scriptsInPage` says which version a page runs, to compare with `scriptsOf` a version.
