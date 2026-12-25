This is Foyer's Expo app, built as a native iPad app (a development build, not Expo Go) and as a web app.

This file holds the rules for building the app, not a description of it. Change it only when how the app is built changes, never to describe a feature: the design's boards say how a view looks and behaves, `decisions/` says why, and the code says how.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

Where Expo's servers can't be reached, such as in a cloud environment that doesn't allow `api.expo.dev` and `docs.expo.dev`:

- Read the installed package's types and source in `node_modules` in place of its docs.
- Set `EXPO_OFFLINE=1` for `expo install`, `expo start` and `expo export`, which then use the versions bundled with the installed Expo. Don't rely on `expo install --check` then: it finds nothing to update.

## Commands

Run these from the repository root:

```bash
pnpm --filter @foyer/client exec expo install <package>  # add a package that needs React Native or Expo, as Adding packages says
pnpm --filter @foyer/client web                          # start the web app
pnpm --filter @foyer/client ios                          # build and run on an iPad simulator
pnpm --filter @foyer/client test                         # the app's tests
pnpm --filter @foyer/client check-web <files>            # run the web checks in those files
pnpm --filter @foyer/client check-web-export             # check the web app as deploys export and serve it
pnpm --filter @foyer/client check-motion                 # measure how smoothly the web app moves
pnpm --filter @foyer/client check-ios-bundle             # build the iPad app's bundle
pnpm --filter @foyer/client check-ios-simulator          # check the iPad app on the simulator, on a Mac
pnpm check                                               # type checks, lint, formatting and design values
pnpm format                                              # fix formatting and import order
```

Run `pnpm check` before declaring any task done.

## Adding packages

- **A package that needs React Native or the Expo SDK,** such as `expo-crypto` or `expo-sqlite`, is added with `expo install`, never `pnpm add`: it picks the version that works with the app's SDK.
- **Any other package,** such as Vitest, a development tool, or `@connectrpc/connect`, which the server uses too, goes in the workspace's catalog, never through `expo install`, which writes a version of its own in `package.json`. `docs/development.md` gives the command.
- **When the SDK also names a version of a package in the catalog,** as it does for TypeScript, add the package to `expo.install.exclude` in `package.json`. Otherwise `expo install --check` asks for the SDK's version.

## The web and the iPad

The app's code is in `src/`, with its tests in `test/` and its checks in `web-checks/`, `motion-checks/`, `open-checks/` and `ios-checks/`. `index.ts` starts it.

- **The iPad and the web share its screens.** What only one of them can do, such as drawing, measuring or hearing a finger, goes in a small part of its own, in two files that export the same: `part.web.ts` for the web and `part.ts` for the iPad. Never write a screen twice, and never ask which platform it is. The web checks never run the iPad's file: `check-ios-bundle` checks that it builds, and `check-ios-simulator` that it works.
- **What shared code asks of a browser** reaches the iPad through a few parts:
  - `src/ipad/elements.ts` gives the iPad's views what the shared code asks of a browser's elements: to use more of them, add it there.
  - Shared code reaches the window only through `wholePage()` from `frame/whole-page`, which is null on the iPad, and follows a finger across it with `followPointers` from `frame/page-pointers`.
  - It hears the device lose its network and get it back through `followNetwork` from `frame/network`, never through the window's `online` and `offline`.
  - It hears a keyboard's keys through `followKeys` from `frame/page-keys`, never through the window. iPadOS only tells the app of the shortcuts in `ipad/shortcuts.ts`, so add there each one that shared code hears.
- **On the iPad, what React draws and what's written on a view can show a frame apart.** Call `keepStill` from `design/still-screen` before a change that does both at once, such as the start of a move that also draws a page, or the iPad flashes.
- **Words that screen readers say as they change,** such as a count, go through `useSaidAsItChanges` from `frame/said-as-it-changes`, never `aria-live`, which nothing on the iPad reads.
- **What the iPad keeps** goes under a name from `keptAs` in `src/session/kept-as.ts`, or in `localStorage`, which does so itself. An app installed to try a preview then never shares it with one that calls the household.
- **`modules/documents/`** is the iPad's native module. What it does that React Native can't goes there, behind a part the web has too.
- **It imports from the shared package** through `@foyer/shared`, which also passes on the shared parts it needs.

## The design

Views follow the design's boards, which the root `AGENTS.md` says where to find.

- **`src/design/` is the only place a value is written:** a colour, a font, a type size, a spacing, a corner, a line width or a move's duration or curve. A value the boards add goes into `tokens.ts` or `colours.ts` first, under a name that says what it's for, and only when none is close. Layout, such as a panel's share of the window, stays in its view. `pnpm check` fails on values written anywhere else (`scripts/check-design-values.mjs`).
- **Styles come from `stylesFrom`** in `design.tsx`, which gives them the design as this device has it: in the light or the dark, with the text as large as the person set it, and clear of the screen's edges.
- **Fonts** are in `assets/`. The iPad's are one TrueType file for each weight and slant, since iPadOS can't thicken or slant one: `scripts/cut-fonts.py` cuts them from the web's. Run it again when one of those changes.

Build views from the app's own parts, never from React Native's or from copies of your own. When the boards need something one of them can't do, extend it:

- **Words:** `Words` from `design/words.tsx`, which takes a kind of text. **Buttons:** `Button` from `design/button.tsx`, never React Native's. **Icons:** `Picture` from `design/picture.tsx`, or `ItemPicture` for one that people pick for an item or a space.
- **Choices of which one is picked:** a `RadioGroup` of `Radio`s from `design/radio.tsx`, or for tabs, a list or a grid, a `ChoiceGroup` of `Choice`s from `design/choices.tsx`. A keyboard can go through both.
- **Questions,** always asked before something changes: `ask` from `frame/questions.ts`. **Messages, with their Undo:** `messages` from `frame/messages.ts`, only for what the page can't confirm or take back (`decisions/when-does-foyer-show-a-message.md`). Its `speak` tells screen readers the rest.
- **Today and now:** `useClock` from `household/clock.ts`, never the device's clock while drawing, or views disagree on the day once midnight has passed.
- **What someone does** becomes changes through the rules in `@foyer/shared`, never through changes put together in a view. The changes of one thing someone does are made in one call, so the household makes all of them or none (`decisions/how-do-devices-stay-in-sync.md`).

## Moving smoothly

Pages move in and out of sight all the time in Foyer, and a phone shows every stutter. `check-motion` measures each move and fails one that stutters past its budget or takes too long to show anything (`motion-checks/README.md`).

- **Only where a view lies, its scale and its opacity move,** as `MovedView`'s `look` says. A move that changes a size, a margin, a colour or a layout lays the page out and paints it again on every frame.
- **A move never renders.** `Motion` from `design/motion.ts` moves its views on the compositor, and a finger's place is written straight to them. Keep a moving value out of React state and context, and never use `Animated` or `Easing`.
- **Draw what a move brings into sight before the move starts,** and keep it from rendering again as it arrives, with `memo` and props that stay the same. Drawn as the move starts, it stalls the move's first frames.
- **A view never renders the frame around it,** which renders every view, those out of sight included. What a view tells the frame or the views beside it goes in a `Store` from `frame/store.ts` that only its readers follow.
- **Work the next frame doesn't need waits for the page to be still,** with `whenStill` from `design/stillness.ts`. A move made of parts, with gaps between them, holds the page with `holdMoving` from its start until it lands.
- **Measure a new or changed move** in `motion-checks/`, and keep it within its budget.

## The web app's files

- **The web app opens from the files its service worker keeps,** those of the last deploy it saw, and a new deploy reaches it later. So the app must work against a backend a deploy ahead of it, as the iPad's must.
- **The web app reloads into a new deploy while it's out of sight,** and only typing holds it back. So keep what someone did in the device's copy or its local storage at once, never only in memory.
- **Every file the web app loads comes from its export,** in `public/` or imported, never from another site: the service worker keeps only the export's files, so anything else fails offline.
- **`service-worker.js`** is the web app's service worker, which `scripts/write-service-worker.mjs` writes into each export with the list of its files.

## Tests

`pnpm --filter @foyer/client test` runs the app's tests in Node with Vitest. They live in `test/`. Those in `test/ipad/` run the iPad's files, and the rest the web's.

Keep logic that needs no React Native in modules of its own, so it can be tested without it.

## Checking the app

The root `AGENTS.md` says which checks to run for which change. Before running, writing or changing a web check or an export check, read `web-checks/README.md`; before an iPad simulator flow, `ios-checks/README.md`.

## Rules

- `ios/` is generated (Continuous Native Generation). Never create or edit it by hand — configure native behavior in `app.json` and config plugins.
- After adding a library with native code, rebuild the development build with `pnpm --filter @foyer/client ios`.
- Prefer recommended Expo modules over third-party libraries. Docs: https://docs.expo.dev/versions/latest/index.md
