This is Foyer's Expo app, built as a native iPad app (a development build, not Expo Go) and as a web app. Pages are drawn with React Native Skia v3, published as `react-native-skia`.

This file holds the rules for building the app, not a description of it. Change it only when how the app is built changes, never to describe a feature: the design's boards say how a view looks and behaves, `decisions/` says why, and the code says how.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

The same applies to Skia: v3 differs from `@shopify/react-native-skia`. Its docs are the files under `https://raw.githubusercontent.com/wcandillon/react-native-skia/main/apps/docs/content/docs/`, such as `canvas/canvas.mdx`, and each folder's `meta.json` lists its pages. They describe the latest release, so check what you use against the installed package's types.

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
pnpm check                                               # type checks, lint, formatting, design values and the two apps apart
pnpm format                                              # fix formatting and import order
pnpm update-golden-images                                # save page drawings that changed on purpose
```

Run `pnpm check` before declaring any task done.

## Adding packages

- **A package that needs React Native or the Expo SDK,** such as `expo-crypto` or `react-native-screens`, is added with `expo install`, never `pnpm add`: it picks the version that works with the app's SDK.
- **Any other package,** such as Vitest, a development tool, or `@connectrpc/connect`, which the server uses too, goes in the workspace's catalog, never through `expo install`, which writes a version of its own in `package.json`. `docs/development.md` gives the command.
- **When the SDK also names a version of a package in the catalog,** as it does for TypeScript, add the package to `expo.install.exclude` in `package.json`. Otherwise `expo install --check` asks for the SDK's version.

## Two apps

The new app is built beside today's, as the root `AGENTS.md` explains. This file is about today's app, except where it says otherwise. What it says of Expo, of Skia, of moving smoothly, of the web and of tests holds for both.

- **The new app's code** is in `src/documents/`, with its tests in `test/documents/` and its checks in `documents/` under `web-checks/`, `motion-checks/` and `open-checks/`.
- **It starts on its own.** `index.web.tsx` starts one app or the other, by the page's address and by which one the household uses, and loads only that one. On the iPad, `index.tsx` starts today's, or the new one in a build made with `EXPO_PUBLIC_IPAD_APP=new`. Nothing in today's app links to the new one.
- **Only `src/switch/` uses both apps,** to move a browser from one to the other when the household switches. Keep it to that: a part either app needs for itself goes in that app.
- **It uses none of today's app,** its design and its helpers for checks included. When it needs something today's app has, write it again for the new app, as its boards show it. A part goes on the list in `scripts/check-apps-apart.mjs` only when it fits both as it is, such as working out repeats, and never when it's a view, a store or sync. A shared part never uses the new app's code.
- **The iPad and the web share its screens.** What only one of them can do, such as drawing, measuring or hearing a finger, goes in a small part of its own, in two files that export the same: `part.web.ts` for the web and `part.ts` for the iPad. Never write a screen twice, and never ask which platform it is. `src/documents/ipad/elements.ts` gives the iPad's views what the shared code asks of a browser's elements: to use more of them, add it there. Shared code reaches the window only through `wholePage()` from `frame/whole-page`, which is null on the iPad, and follows a finger across it with `followPointers` from `frame/page-pointers`. It hears a keyboard's keys through `followKeys` from `frame/page-keys`, never through the window. iPadOS only tells the app of the shortcuts in `ipad/shortcuts.ts`, so add there each one that shared code hears.
- **On the iPad, what React draws and what's written on a view can show a frame apart.** Call `keepStill` from `design/still-screen` before a change that does both at once, such as the start of a move that also draws a page, or the iPad flashes.
- **What the iPad keeps** goes under a name from `keptAs` in `src/session/kept-as.ts`, or in `localStorage`, which does so itself. The trial's app then never shares it with one that calls the household.
- **The iPad's fonts** are one TrueType file for each weight and slant, since iPadOS can't thicken or slant one: `scripts/cut-documents-fonts.py` cuts them from the web's. Run it again when one of those changes.
- **It imports from the shared package** through `@foyer/shared/documents`, which also passes on the shared parts it needs.

## Where things are

These are the folders of today's app.

- `src/app/`: Expo Router's routes. Every file there is a screen and `_layout.tsx` files define navigators; keep everything else out. Import `Link`, `router` and `useLocalSearchParams` from `expo-router`.
- `src/shell/`: the frame around the views, shown by `src/app/(household)/_layout.tsx`, and what every view shares, such as layers, sheets and today.
- `src/design/`: what every view is drawn with, from the tokens up.
- `src/cards/`: the cards, the row of all the cards and the account menu.
- `src/calendar/` and `src/today/`: the Calendar, its events, and the day's list of tasks.
- `src/spaces/`, `src/notebook/` and `src/tasks/`: spaces, their notebooks and notes, lists and items.
- `src/capture/`: the capture sheet.
- `src/budget/`: the Budget space's items and their amounts.
- `src/page/`, `src/ink/` and `src/text/`: drawing pages, with their stickers, the Pencil's ink and typed text.
- `src/sync/`: the connection to the household and what each device keeps.
- `src/session/`, `src/people/`, `src/usage/` and `src/backend/`: signing in, members, Usage and the backend's status.
- `modules/foyer-ink/`: the iPad's native module for the Pencil and sharp zoom.
- `test/`: unit tests and golden images. `web-checks/`, `web-export-checks/` and `ios-checks/`: checks of the whole app.
- `service-worker.js`: the web app's service worker, which `scripts/write-service-worker.mjs` writes into each export with the list of its files.

A file with a `.web.ts` or `.web.tsx` sibling runs only on the iPad, so the web checks never run it: `check-ios-bundle` checks that it builds, and `check-ios-simulator` that it works.

## The design

Views follow the design's boards, which the root `AGENTS.md` says where to find.

The new app's `src/documents/design/` is to it what `src/design/` is to today's app: the only place a value is written, which `pnpm check` checks in both. The rest of this section is about today's app.

- `src/design/` is the only place a colour, a font, a type size, a spacing, a corner, a line width or a move's duration, curve or spring is written. A value the boards add goes into `tokens.ts` first, under a name that says what it's for, and only when no token is close. Layout, such as a field's least width or a panel's share of the window, stays in its view. `pnpm check` fails on values written anywhere else (`scripts/check-design-values.mjs`).
- Text takes one of the kinds in `text` from `styles.ts`, which fixes its family, weight, size and colour; `textState` changes one of them for text that's done, an alert, chosen or reversed.
- Fonts are in `assets/fonts/`. The web loads WOFF2 copies of the TrueType files, made with `fonttools ttLib.woff2 compress`: make them again when one changes. The boards draw handwriting in a font only to stand in for the Pencil's ink, so the app never bundles it.

Build views from the building blocks below, never from React Native's own or from copies of your own. When the boards need something one of them can't do, extend it:

- **Buttons:** `src/design/buttons.tsx`, never React Native's `Button`. Pick the look the boards use. Anything else people do is a gesture on the paper.
- **Fields:** `Field` from `src/design/field.tsx` wherever people type, except on a page, never a bare `TextInput`.
- **Motion:** a move that runs on its own, such as a slide, a fade or paper growing, goes through `Motion` and `MovedView` from `src/design/motion-value.tsx`, and a finger moves one with `Motion.set`. `moveAt`, `letGo` and `useLift` from `src/design/motion.ts` are for what `Motion` can't do yet, such as springs. Never `Animated.timing`, `Animated.spring` or `Easing`.
- **Dragging paper** along one line: `PaperDrag` from `src/design/paper-drag.ts`, never a drag of your own.
- **A list whose rows or lines are dragged** scrolls in a `DragScrollView` from `src/shell/drag-scroll.tsx`, never a bare `ScrollView`, so that it scrolls under a row held at its edges, and a drag in it follows `useDragScroll()`.
- **Pictures:** drawn with views in `src/design/pictures.tsx`, by their marks on the boards' 24-point grid, never image files.
- **Menus:** `src/design/menu.tsx`. **A view's title row:** `TitleRow` from `src/shell/title-row.tsx`.
- **Sheets:** `Sheet` from `src/shell/sheets.tsx`. **Questions**, always asked before something changes: `Question` from `src/shell/question.tsx`. **Undo** and short messages: `useOfferUndo()` from `src/shell/undo-message.tsx`.
- **Opening an item** in front of a view: `useOpenItem()` and `useCloseLayer()` from `src/shell/layers.tsx`.
- **Today:** `useToday()` from `src/shell/today.ts`, never `localToday()` while drawing, or views disagree on the day once midnight has passed.
- **A note's name:** `titleOf`, and `spokenNote` for screen readers, from `src/notebook/notes.ts`, never its `title`, which an untitled note leaves empty.

## Moving smoothly

Paper moves in and out of sight all the time in Foyer, and a phone shows every stutter. `check-motion` measures each move and fails one that stutters past its budget, or, in the new app, takes too long to show anything (`motion-checks/README.md`).

- **Only where a view lies, its scale and its opacity move,** as `MovedView`'s `look` says. A move that changes a size, a margin, a colour or a layout lays the page out and paints it again on every frame.
- **A move never renders.** `Motion` moves its views on the compositor on the web and on the native driver on the iPad, and `Motion.set` writes a finger's place straight to them. Keep a moving value out of React state and context.
- **Draw what a move brings into sight before the move starts,** out of sight while the touch that starts it lands, as the pile draws a paper as its card lifts (`prepare` in `src/shell/papers-over-list.tsx`), and keep it from rendering again as it arrives, with `memo` and props that stay the same. Drawn as the move starts, it stalls the move's first frames.
- **A view never renders the frame around it,** which renders every view, those out of sight included. What a view tells the frame or the views beside it, such as where the capture starts or its title, goes in a store that only its readers follow (`CaptureStarts` in `src/shell/capture-place.tsx`).
- **Sync's state renders every view that reads the household,** so `#changed()` in `src/sync/household-sync.ts` is only for changes to what views read.
- **Work the next frame doesn't need waits for the page to be still,** with `whenStill` from `src/design/stillness.ts`, such as writing the address, which renders every view. A move made of parts, with gaps between them, holds the page with `holdMoving` from its start until it lands.
- **A move that goes nowhere still runs every frame.** Start a value where its view rests, and move it only when where it rests changes.
- **Measure a new or changed move** in `motion-checks/`, and keep it within its budget.

## Pitfalls

- **Hidden views stay mounted** inside `KeptWhileHidden` and keep their state. Do what only the view in front should do, such as drawing a page, only while `useInFront()` says so and `useCovered()` doesn't (`src/shell/in-front.tsx`). Never hide views with React Activity: Skia's canvas crashes when it's shown again.
- **On the web, `pointerEvents: "none"` isn't enough** to stop touches: a child with `"auto"`, or inside `"box-none"`, still takes them. Make a view that must take none `inert` with `inertOnWeb` (`src/shell/inert.ts`).
- **On the web, `overflow: "hidden"` still scrolls:** a browser bringing something inside the view into sight, such as a focused field, shifts everything in it. Make a view clip with `clipped` from `src/design/styles.ts`, which nothing can scroll.
- **Animated stops a value once no view uses it,** even for a moment. Keep the element a moving value moves: raise it with `zIndex` rather than draw it elsewhere.
- **A `PanResponder`'s `dx` and `dy` start again** when it takes the touch. Measure a finger from where and when it touched with `fingerOf` (`src/design/touches.ts`).
- **One thing a person does is one action.** The changes made in one `#make` in `src/sync/household-sync.ts` are applied all or none, so make them in one call (`decisions/how-do-devices-stay-in-sync.md`). A change to an item's date or time also places or moves its stickers, in the same action.
- **The iPad's copy of the household:** raise `copyLayout` in `src/sync/household-database.ts` whenever its tables change, and never change the layout of the tables of unsent changes and of when pages were opened without moving what they hold. Keep to the part of expo-sqlite it uses, so its tests can run it on Node's SQLite (`test/node-sqlite.ts`).
- **A page's ink:** the page the device is on follows it with `sync.followInk`. A page shown beside it uses `sync.showInk`, with one `sync.hideInk` for each, since a page can show in two places at once.

## Pages

- A page is drawn in points from its top-left corner, whatever its size or zoom. `PageDrawing` holds what's on it, in the page's own points, and both apps draw it.
- **On the iPad,** `src/page/page-sheet.tsx` puts the page's canvas inside a `ScrollView` that iOS zooms. Anything drawn on the page, such as the Pencil's ink, goes inside that sheet, never in a view over it, which drifts apart while iOS animates the zoom. Zoom it through the `ScrollView`'s ref: the `zoomScale` prop's first value doesn't take.
- **On the web,** `src/page/page-sheet.web.tsx` draws the desk in one canvas and moves a camera over it (`src/page/sheet-camera.ts`).
- **Views on a page,** such as stickers, are `PageSheet`'s children, laid out in the page's points. Skia on the web has no fonts but those the app bundles, so words on a page, other than typed text, are views. What's printed around a page, rather than on it, goes in `PageSheet`'s `around`.
- **Borders on a page** go on a view that clips, with `clipped`: React Native draws any other border at the screen's scale, which shows its pixels when zoomed in.
- **Sizes on a page:** a drag on a view on a page is in screen points: divide it by `usePageScale()`. Divide a size printed around a page by `useSheetScale()` to keep it the same at every zoom (`src/page/page-scale.ts`).
- **Touches on a page** go to the page unless a view on it asks for them with `pointerEvents: "auto"`. On the web the page captures the pointer, so a `Pressable` on a page never hears a press: a view on a page that's only tapped uses the sticker drag's hook with only `tapped` (`src/page/sticker-drag.ts`).
- **Stacking:** stickers, ink and text stack in the order they were placed (`decisions/what-is-a-page.md`), through `stackOnPage` (`src/page/stacking.ts`), never by an order of a view's own.
- **Skia's canvas draws a frame later than React,** so let go of a replaced picture a moment after. On the web, ink is drawn from pictures of each layer (`src/page/ink-snapshots.tsx`), and a new element draws them again, so make one only when what the layer draws changes.
- **The Apple Pencil** writes through a native view from `modules/foyer-ink`, inside the zoomed sheet. PencilKit adds a stroke to its drawing a frame after the pen lifts, and replacing its drawing in between loses the stroke, so the view lets go of drawn strokes only while none is on its way in (`modules/foyer-ink/ios/PencilView.swift`).
- **A pen on the web,** such as a tablet's, writes through the web sheet, which hands its pointer, never a finger's or the mouse's, to the view `pencil` puts over the page (`src/page/pen-sheet.ts`).

## The web app's files

- **The web app opens from the files its service worker keeps,** those of the last deploy it saw, and a new deploy reaches it later. So the app must work against a backend a deploy ahead of it, as the iPad's must.
- **Hold the reload while it would lose something.** The web app reloads into a new deploy while it's out of sight. Open sheets and layers, unsaved changes and a focused field already hold it: anything else that keeps what someone did only in memory holds it too, with `useHoldsReload` in `src/shell/reload-holds.ts`.
- **Every file the web app loads comes from its export,** in `public/` or imported, never from another site: the service worker keeps only the export's files, so anything else fails offline.
- **The web app loads the first view's files together** before the router starts, so it doesn't load each one only once the one before it has run. A view added under `src/app/(household)/` goes into `views` in `src/shell/first-view.ts`.

## Skia on the web

- `index.web.tsx` loads CanvasKit before the app starts, so any screen can import Skia directly. What `index.web.tsx` imports itself, or loads before CanvasKit has loaded, runs before then, so it never imports Skia, directly or through what it imports.
- `postinstall` copies `canvaskit.wasm` into `public/`. It is generated: never commit it.

## Tests

`pnpm --filter @foyer/client test` runs the app's tests in Node with Vitest. They live in `test/`. Those in `test/documents/` run the new app's web files, and those in `test/documents/ipad/` its iPad ones.

- **Unit tests** cover plain TypeScript code, such as `src/page/sheet-camera.ts`. Keep logic that needs no React Native in modules like that, so it can be tested on its own.
- **Golden images** check what pages draw. `expectToMatchGoldenImage` in `test/golden-image.ts` draws Skia elements on the CPU with Skia's headless build and compares them pixel by pixel with a PNG in `test/golden-images/`. Each feature that draws something adds its own images.
- Tests swap `react-native-skia` for its headless build, which has no `Canvas` and no React Native. So keep what a page draws in a component made only of Skia elements, such as `PageDrawing`, apart from the React Native view that sizes the canvas and hosts it.
- A drawing that throws or logs an error fails its test with that error, before it's compared or saved. The headless build also lacks some of the app's helpers, such as `vec`: a drawing that calls one fails with "is not a function", so write the value out instead, such as `{ x, y }` for a point.
- When a drawing differs, the test writes it and a diff, with the changed pixels in red, to `test/golden-images/failures/`. Look at both before deciding the change is intended. If it is, or the image doesn't exist yet, run `pnpm update-golden-images` from the repository root and commit the new images with the change, so the pull request shows them.

## Checking the app

The root `AGENTS.md` says which checks to run for which change. Before running, writing or changing a web check or an export check, read `web-checks/README.md`; before an iPad simulator flow, `ios-checks/README.md`. They also list the hooks development builds give checks, such as laying every card over the open view to compare with the boards.

## Rules

- `ios/` is generated (Continuous Native Generation). Never create or edit it by hand — configure native behavior in `app.json` and config plugins.
- After adding a library with native code, rebuild the development build with `pnpm --filter @foyer/client ios`.
- Prefer recommended Expo modules over third-party libraries. Docs: https://docs.expo.dev/versions/latest/index.md
