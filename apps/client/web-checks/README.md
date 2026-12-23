# Web checks

Playwright checks of the whole web app, one `*.check.ts` file each, run by `pnpm --filter @foyer/client check-web` in an iPad's and a phone's viewport at once. [Development](../../../docs/development.md#checking-the-app) explains how they run, their backend, and how to read a trace in a terminal. Export checks, at the end, are their kin in `web-export-checks/`.

## When to run one

CI doesn't run the web checks, and no change needs them to pass: they're a tool, worth their few minutes only where they check what nothing else does. Run one when your change could break the flow it covers in a way the unit tests can't see: what another device sees after a change, working offline, gestures such as drags, swipes and pinches, moving between views, or what differs between the iPad's viewport and the phone's. Logic a unit test can cover needs a unit test instead, and how a view looks needs a look at the view against its boards.

Each file is named after the part of the app it checks, such as `capture`, `notebook` or `calendar-month`, and each check's name says what it does, such as "moves a task in its list by dragging it". Search the checks for the words of the flow you changed, such as `grep -n "repeat" apps/client/web-checks/*.check.ts`, and run only what you find, by file name or with `--grep "<name>"`. Never run them all: that takes over 20 minutes, longer than a command may run in a cloud session's foreground.

The new app's checks are in `documents/`, and open it at its own address, `/new`. They use `browser.ts`, `screenshot.ts` and `sign-in.ts`, and none of the other helpers, which know today's app. `openNewApp` in `documents/new-app.ts` signs in and fills the check's own household with made-up pages, as **Settings > Add made-up pages** does. Run only them with `check-web web-checks/documents`.

The checks in `switch/` move a household from today's app to the new one and back, so they use both apps' helpers. They take the owner's steps themselves, with the token in `sign-in.ts`.

## When a check fails

If it fails because your change changed its flow on purpose, update the check, or delete it if the flow is gone, in the same pull request. If it fails on something your change doesn't touch, the check may be out of date or flaky: search the open issues for its name, file it if it isn't there, and carry on, rather than fix it on the spot or rerun it until it passes.

A run that's stopped can leave its backend running on port 8788, and the next run then fails at the start: stop it with `pkill -f -- '--port [8]788'`.

## Writing a check

Add one only for a flow that's easy to break unnoticed and hard to confirm any other way, such as a change reaching another device. Every check is code to keep up to date as the views change, so most changes add none.

- **Viewports:** a check whose behaviour doesn't depend on the screen, such as how a change syncs or what a form refuses, takes the tag `oneViewport` from `browser.ts` and runs in the iPad's only. One of layout, gestures or anything the phone does differently runs in both. A check of what only one of them does, such as the new app's columns or a swipe from a phone's edge, takes `onlyWide` or `onlyPhone`.
- **Signing in:** sign in with `signIn` from `sign-in.ts`, as one of the members listed there, the only ones the checks' backend at `http://localhost:8788` lets in. It signs in to a household of the check's own, named by `checksHousehold()` after the check's id. A check that needs two people signs both in to the same household.
- **A check expects only what it made.** Its household starts empty, with the members' first spaces, and nothing else changes it. A check that depends on a date, such as a week some weeks ahead, works whichever month that week falls in.
- **Tasks:** a check that adds tasks can work on a personal space of its own, made by `openSpaceOfItsOwn` from `tasks.ts`. `sameMemberOnAnotherDevice` opens the same space in another tab.
- **Another device:** what another tab shows after a change goes through `expectOnAnotherDevice` from `another-device.ts`, which waits longer than Playwright's default. If it still times out, look at its trace, kept with `--trace retain-on-failure`: a delay that long is a bug to file, not a timing to wait out.
- **Who is on a page:** a check that counts them meets on a page no other check opens, such as a day page a year ahead: every check opens on the Calendar's day and is counted there.
- **Waiting for a change to be saved:** wait on what shows it, with Playwright's own `expect`, or with `expect.poll` and short, even `intervals`, such as `[100]`. Its usual intervals grow to a second, so each wait can lose up to that long.
- **Something moving,** such as a marker gliding: record until it has arrived and ask for one position on the way, not a number of frames: a busy machine draws fewer.
- **After a move in the new app:** expect what the move brings, such as the new page's title, then wait with `untilNothingMoves` from `documents/new-app.ts` before measuring or touching anything. Scroll to a row before recording a move that starts from it, since a tap scrolls to it first.
- **Finding things:** by role and text, as a person would, such as `getByRole("button", { name: "Sign out" })`, never by the page's structure or styles, which change as views follow the design. A list's rows are list items. The view under an open layer is hidden from screen readers, so `getByRole` finds only the top layer's buttons.
- **Screenshots:** save what a check shows with `saveScreenshot` from `screenshot.ts`, into `screenshots/`.
- Code that runs only on the iPad, such as a file with a `.web.ts` sibling, never runs in these checks.

## Moving around in a check

The helpers are grouped by what they work on: `moving.ts` (all the cards), `calendar-pages.ts` and `pages.ts` (the Calendar and its pages), `capture.ts`, `tasks.ts` (spaces and items), `notes.ts` (notebooks), `ink.ts`, `google-calendar.ts` (the account menu and a fake Google) and `sync-status.ts`. Look for one there before writing your own. What's easy to get wrong:

- Foyer opens on the Calendar on today. `openCard` goes out to all the cards and opens one by its name, and `openToday` brings the Calendar back to today from any view.
- On a phone, the Calendar has no switch between day, week and month: `show` lays the week or the month over the day's list from the pile, and a day's page is laid with `layPaper(page, "Day page")`. A phone shows only a few of a week's columns, so `columnInView` brings a day's into view first.
- On the Calendar's month, pick a day with `pickDayInMonth` before opening it.
- All-day events past a day's head's slots pile on its last, so a check that taps an event's sticker puts the event on a day its other events don't use, whose date `weekdayDateInBrowser` gives.
- A task or an event opened lies in front of the view as a dialog named by its title, `itemLayer` from `tasks.ts`. A note opens its space's notebook, `notebookLayer` from `notes.ts`, but a note opened from the capture is a dialog named "Note: " and its title, or "New note" until it's made, closed with its Done.
- How the device stands with the household shows only among the cards: wait for it with `upToDate`, `saved`, `notSavedYet` and `offline` from `sync-status.ts`.

## Hooks in development builds

Production builds have none of these.

- `window.foyerTest.sync()` gives how the device stands with the household, which `sync-status.ts` reads.
- `window.foyerTest.scene()` gives what's on the open page: its id, kind and size, its stickers, and its strokes in the order they were drawn. `window.foyerTest.addStrokes(fixture)` adds a stroke fixture's strokes to the open page as if a pen had just drawn them, pushes them through sync and returns their ids (`src/page/scene-hooks.tsx`, `scene.check.ts`).
- `window.foyerTest.offerUndo(message)` offers Undo, and `window.foyerTest.undone()` says which offers were undone.
- `window.foyerTest.throwInOpenView()` makes the open view throw while it's drawn, as a bug in it would.
- `window.foyerTest.showCards()` lays every card, and a card in each state, over the open view, to compare with the boards.
- In the new app, `window.foyerDocuments.sync` is the device's sync itself (`src/documents/sync/sync.ts`): its `state` says what the app shows, and `make` and `write` do what a person would. `window.foyerDocuments.signOut()` signs out.

## Stroke fixtures

Real Apple Pencil strokes, recorded on an iPad, in `packages/shared/test/fixtures/strokes/`: one JSON file each, holding each stroke's Protocol Buffers JSON form, so a diff shows them. Import them by name from `@foyer/shared/stroke-fixtures`, and read one with `readStrokeFixture` from `@foyer/shared`. Each has a golden image drawn by Skia, `stroke-fixture-<name>`. The repository is public, so a fixture holds only neutral content, such as a sample sentence or a scribble, never a signature or anything personal. Recording one needs the owner and a real iPad, as [Development](../../../docs/development.md) explains.

## Export checks

Playwright checks in `web-export-checks/`, run by `check-web-export` against the web app as deploys export it, served by a backend of their own at `http://localhost:8789` without Expo's server. Each check first deploys the version it needs with `deploy` from `web-export-checks/versions.ts`: `current`, the app as it is, `earlier`, the same app exported without minifying, so every file has another name, or `missingInbox`, `current` without the Inbox view's file. Deploying `current` under a tab opened on `earlier` stands in for a deploy under an open tab, and deploying `missingInbox` for a deploy that lost one of its files. They use the web checks' helpers, such as `signIn` and `saveScreenshot`, but have no `window.foyerTest`: they read how the device stands among the cards with `upToDateAmongTheCards`.

Each export has its service worker, which keeps the app's files on the device. `web-export-checks/kept-files.ts` follows it from outside: `countTakeovers` counts the versions that take over a page with their kept files, `takenOver` waits for them, `outOfSight` and `backIntoSight` stand in for switching away from the app and back, and `scriptsInPage` says which version a page runs, to compare with `scriptsOf` a version. A check of what a browser does without kept files blocks service workers with `test.use({ serviceWorkers: "block" })`, as `view-files.check.ts` does.
