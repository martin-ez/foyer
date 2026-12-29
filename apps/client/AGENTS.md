# Rules for the app

The [README](README.md) says how the app works and how to run and check it. This file holds the rules for changing it. It's a native iPad app, a development build rather than Expo Go, and a web app.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

Where Expo's servers can't be reached, such as in a cloud environment that doesn't allow `api.expo.dev` and `docs.expo.dev`:

- Read the installed package's types and source in `node_modules` in place of its docs.
- Set `EXPO_OFFLINE=1` for `expo install`, `expo start` and `expo export`, which then use the versions bundled with the installed Expo. Don't rely on `expo install --check` then: it finds nothing to update.

## Commands and packages

The [README](README.md) has the commands to run, check and update the app. Run `pnpm check` before declaring any task done, and `pnpm format` to fix formatting and the order of imports.

- **A package that needs React Native or the Expo SDK,** such as `expo-crypto` or `expo-sqlite`, is added with `expo install`, never `pnpm add`: it picks the version that works with the app's SDK.
- **Any other package,** such as Vitest or `@connectrpc/connect`, goes in the workspace's catalog, with `pnpm --filter @foyer/client add --save-catalog <package>`, never through `expo install`, which writes a version of its own in `package.json`.
- **When the SDK also names a version of a package in the catalog,** as it does for TypeScript, add the package to `expo.install.exclude` in `package.json`. Otherwise `expo install --check` asks for the SDK's version.
- **After adding a library with native code,** build the iPad app again with `pnpm --filter @foyer/client ios`.
- **Prefer recommended Expo modules** over third-party libraries.
- **`ios/` is generated.** Never create or edit it by hand: configure native behaviour in `app.json` and config plugins.

## The web and the iPad

- **The iPad and the web share its screens.** What only one of them can do, such as drawing, measuring or hearing a finger, goes in a small part of its own, in two files that export the same: `part.web.ts` for the web and `part.ts` for the iPad. Never write a screen twice, and never ask which platform it is. The web checks never run the iPad's file: `check-ios-bundle` checks that it builds, and `check-ios-simulator` that it works.
- **What shared code asks of a browser** reaches the iPad through a few parts:
  - `src/ipad/elements.ts` gives the iPad's views what the shared code asks of a browser's elements: to use more of them, add it there.
  - Shared code reaches the window only through `wholePage()` from `frame/whole-page`, which is null on the iPad, and follows a finger across it with `followPointers` from `frame/page-pointers`.
  - It hears a press before what's pressed does by listening on the element, with `capture`, never through `onPointerDownCapture` or `onClickCapture`: React Native for Web leaves both out without a word.
  - It hears the device lose its network and get it back through `followNetwork` from `frame/network`, never through the window's `online` and `offline`.
  - It hears a keyboard's keys through `followKeys` from `frame/page-keys`, never through the window. iPadOS only tells the app of the shortcuts in `ipad/shortcuts.ts`, so add there each one that shared code hears.
- **On the iPad, what React draws and what's written on a view can show a frame apart.** Call `keepStill` from `design/still-screen` before a change that does both at once, such as the start of a move that also draws a page, or the iPad flashes.
- **A view that fades or moves has a size of its own.** The iPad leaves what's in one without a height out of what it tells screen readers, while it still shows and takes taps.
- **Words that screen readers say as they change,** such as a count, go through `useSaidAsItChanges` from `frame/said-as-it-changes`, never `aria-live`, which nothing on the iPad reads.
- **What the iPad keeps** goes under a name from `keptAs` in `src/session/kept-as.ts`, or in `localStorage`, which does so itself. An app installed to try a preview then never shares it with one that calls the household.
- **What React Native can't do on the iPad** goes in its native module, `modules/documents/`, behind a part the web has too.

## The design

Views follow [the design's principles](src/design/README.md), and its boards, which the root `AGENTS.md` says where to find.

- **`src/design/` is the only place a value is written:** a colour, a font, a type size, a spacing, a corner, a line width or a move's duration or curve. A value the boards add goes into `tokens.ts` or `colours.ts` first, under a name that says what it's for, and only when none is close. Layout, such as a panel's share of the window, stays in its view. `pnpm check` fails on values written anywhere else (`scripts/check-design-values.mjs`).
- **Styles come from `stylesFrom`** in `design.tsx`, which gives them the design as this device has it: in the light or the dark, with the text as large as the person set it, and clear of the screen's edges.
- **Fonts** are in `assets/`. The iPad's are one TrueType file for each weight and slant, since iPadOS can't thicken or slant one: `scripts/cut-fonts.py` cuts them from the web's. Run it again when one of those changes.

Build views from the app's own parts, never from React Native's or from copies of your own. When the boards need something one of them can't do, extend it:

- **Words:** `Words` from `design/words.tsx`, which takes a kind of text. **Buttons:** `Button` from `design/button.tsx`, never React Native's. **Icons:** `Picture` from `design/picture.tsx`, or `ItemPicture` for one that people pick for an item or a space.
- **What scrolls:** `ScrollView` from `design/scroll-view.tsx`, never React Native's, which in a browser still says where it's scrolled to after it has gone, and then that it's at its start.
- **Choices of which one is picked:** a `RadioGroup` of `Radio`s from `design/radio.tsx`, or for tabs, a list or a grid, a `ChoiceGroup` of `Choice`s from `design/choices.tsx`. A keyboard can go through both.
- **Questions,** always asked before something changes: `ask` from `frame/questions.ts`. **Messages, with their Undo:** `messages` from `frame/messages.ts`, only for what the page can't confirm or take back (`decisions/when-does-foyer-show-a-message.md`). Its `speak` tells screen readers the rest.
- **Today and now:** `useClock` from `household/clock.ts`, never the device's clock while drawing, or views disagree on the day once midnight has passed.
- **What someone does** becomes changes through the rules in `@foyer/shared`, never through changes put together in a view. The changes of one thing someone does are made in one call, so the household makes all of them or none (`decisions/how-do-devices-stay-in-sync.md`).

## Moving smoothly

Pages move in and out of sight all the time in Foyer, and a phone shows every stutter. `check-motion` fails a move that does (`motion-checks/README.md`).

- **Only where a view lies, its scale and its opacity move,** as `MovedView`'s `look` says. A move that changes a size, a margin, a colour or a layout lays the page out and paints it again on every frame.
- **A move never renders.** `Motion` from `design/motion.ts` moves its views on the compositor, and a finger's place is written straight to them. Keep a moving value out of React state and context, and never use `Animated` or `Easing`.
- **Draw what a move brings into sight before the move starts,** and keep it from rendering again as it arrives, with `memo` and props that stay the same. Drawn as the move starts, it stalls the move's first frames.
- **A view never renders the frame around it,** which renders every view, those out of sight included. What a view tells the frame or the views beside it goes in a `Store` from `frame/store.ts` that only its readers follow.
- **Work the next frame doesn't need waits for the page to be still,** with `whenStill` from `design/stillness.ts`. A move made of parts, with gaps between them, holds the page with `holdMoving` from its start until it lands.
- **Measure a new or changed move** in `motion-checks/`, and keep it within its budget.

## The web app's files

- **The web app opens from the files its service worker keeps,** those of the last deploy it saw, and a new deploy reaches it later. So the app must work against a backend a deploy ahead of it, as the iPad's must.
- **The web app reloads into a new deploy while it's out of sight,** and only typing and `holdReload` from `frame/reloading` hold it back. So keep what someone did in the device's copy or its local storage at once, never only in memory. While that can't be done yet, as with a photo still being prepared, hold the reload.
- **Every file the web app loads comes from its export,** in `public/` or imported, never from another site: the service worker keeps only the export's files, so anything else fails offline.

## Tests

The app's tests run in Node with Vitest. They live in `test/`: those in `test/ipad/` run the iPad's files, and the rest the web's. Keep logic that needs no React Native in modules of its own, so it can be tested without it.

The root `AGENTS.md` says which checks to run for which change. Before running, writing or changing one, read the README of its folder.
