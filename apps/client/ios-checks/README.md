# iPad simulator checks

Maestro flows, one `.yaml` file each, run by `pnpm --filter @foyer/client check-ios-simulator` on the booted iPad simulator, against the installed development build, the local backend and Expo's development server. They need a Mac: [Development](../../../docs/development.md#the-ipad-simulator) explains how to run the app on the simulator and start what the flows need. Run them, when you're on a Mac, for any change to code only the iPad runs, such as the Keychain or the Pencil.

## Writing a flow

- **Starting:** start each flow with `- runFlow: steps/open-and-sign-in.yaml`, which opens the app afresh from Expo's server and signs in without Google as `you@example.com`, or with `steps/open.yaml`, which stops on the sign-in screen. Only development builds can sign in without Google. A flow that opens the app itself, as `kept-member.yaml` does, opens it from `${EXPO_SERVER}`, and a script that calls the local backend calls it at `${BACKEND}`: `run.sh` gives both, since another checkout can hold their usual ports.
- **Finding things:** by their text or accessibility label, as with the web checks. Save what a flow shows with `takeScreenshot`, named like the web checks' screenshots, such as `first-page-ipad`.
- **Points on the screen,** such as where a flow draws on a day's page, are laid out for the iPad Pro 11-inch held upright, and the flow says where the page lies there. Read the page's place from the elements' bounds with `maestro hierarchy` when a layout moves it.
- **Moving around:** open a card with `steps/open-card.yaml`, given its name as `CARD`, and the account menu with `steps/open-account.yaml`. A task's or an event's details open from the second line of its page's head, which Maestro taps by its name: the title, a comma and that line.
- **Tasks:** add one with `steps/capture-task.yaml` and close the capture with a tap beside it, `steps/close-capture.yaml`. The household a flow runs in can hold more items than the screen, so scroll to the task with `steps/find-in-list.yaml`, and delete the tasks the flow adds with `steps/delete-open-task.yaml`.
- **Typing:** a field that redraws as it's typed into, such as the capture's, can lose a letter Maestro types quickly, so type what the flow looks for later one letter at a time, with `steps/type.yaml`.
- **Waiting:** an item's page grows out of its sticker or row, so wait with `waitForAnimationToEnd` before tapping its head. Wait until the app is up to date on the element `sync-status`, which development builds draw unseen, since only all the cards show it.
- **Pages:** a page a flow draws on can hold ink and stickers from earlier runs, so check the strokes and stickers the flow added by their ids, not how many the page holds, as `sharp-zoom.yaml` does.
- **Panels:** a panel beside the page scrolls only under a swipe that starts on it, while `scrollUntilVisible` swipes in the middle of the screen, and Maestro counts what a panel clips as visible: swipe on the panel itself to reach a button low in it.
- **Taps:** Maestro's taps land about 340 ms apart, too slow for a page's double tap.

## The Pencil

The simulator has no Pencil, so iPadOS's palette of the Pencil's tools shows over every open page there, with a switch beside its tools, Draw with the mouse, which lets the mouse and Maestro's swipes draw, while the page doesn't move with them. Flows turn it on and choose a tool with the `pencil` link below, not the palette. With it on, the mouse also writes in fields instead of tapping them, and a simulator on iPadOS 27 reads that handwriting as the iPad does (`field-handwriting.yaml`). `stroke-fixtures.yaml` adds recorded strokes, which `web-checks/README.md` describes, to the day page.

## Hooks in development builds

Development builds follow `foyer://dev/` links where the app is, without opening a route (`src/app/+native-intent.tsx`, `src/shell/dev-links.ts`):

- `- openLink: foyer://dev/zoom?scale=4&x=300&y=420` zooms the open page so one of its points takes four screen points, with its point (300, 420) in the middle. Add `&animated=1` to animate it as iOS does after a pinch, and `&fingers=1` to zoom it as two fingers do, letting go once it rests, so a page that zooms in steps settles at one, as people leave it (`zoom-steps.yaml`).
- `- openLink: foyer://dev/add-strokes?fixture=<name>` adds a stroke fixture to the open page.
- `- openLink: foyer://dev/pencil?mouse=1&tool=eraser` turns Draw with the mouse on, or off with `mouse=0`, and chooses a tool in the Pencil's palette: `pen`, `monoline` for the even line, or `eraser`. Add `&ink=blue` to choose the pen's ink: `black`, `blue` or `red`. The page has the choice a moment after Maestro opens the link, so flows open it through `steps/choose-pencil.yaml`, with the link's query as `CHOICE`, which waits for the element `pencil` to show it before the next swipe.
- `- openLink: foyer://dev/delay-handoff?ms=1500` delays telling the Pencil's view that Skia drew each stroke. Maestro can't start a stroke as soon after the last as quick handwriting does, so a flow that needs one to start before the view lets go of the last uses it and draws strokes longer than that (`quick-strokes.yaml`).
- `- openLink: foyer://dev/cards` lays every card, and a card in each state, over the open view, to compare with the boards.
- The element `scene` holds what's on the open page as JSON, read with `copyTextFrom` and then `assertTrue` on `JSON.parse(maestro.copiedText)`. The element `pencil` says what the Pencil does, as `tool=eraser ink=black mouse=1`. The element `page-rest` holds where the page last came to rest: the part shown in its points (`x`, `y`, `width` and `height`), the `zoom`, and the page's size as `page`.

## Offline

`- runScript: {file: steps/take-offline.js, env: {SECONDS: 120}}` has the local backend refuse `you@example.com`'s sync connections for that long, and `SECONDS: 0` brings the iPad back, which the flow's `onFlowComplete` also runs, so that a flow that fails offline doesn't leave the flows after it offline too. Back online, the iPad connects at its next try, within half a minute, so wait that long for it to be up to date (`offline.yaml`).

## The new app's flows

The new app's flows are in `documents/`, apart from today's as the two apps are, and only run when named: `pnpm --filter @foyer/client check-ios-simulator ios-checks/documents`. They need a build that opens the new app, and Expo's server started for it too, both with `EXPO_PUBLIC_IPAD_APP=new`, as [Development](../../../docs/development.md#the-ipad-simulator) explains. They open the app with `steps/open.yaml`, and fill it with "Add made-up pages" in Settings, which development builds have. The hooks above are today's app's. A tap on a line's words puts the caret in them, and a tap on an item's row opens its page, but puts the caret in its name while someone types on the page: open it then by its arrow, "Open" and its name. Every field has the label of its row's kind, such as "Heading", so a flow that taps a kind in a list should pick one the page has no row of. What a flow types keeps every letter, so it needs no `steps/type.yaml`. Maestro can't hold ⌘, ⌥ or ⇧: press those keys by hand, with the simulator's **I/O > Input > Send Keyboard Input to Device** on, so that it doesn't take them itself.
