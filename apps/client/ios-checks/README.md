# iPad simulator checks

Maestro flows, one `.yaml` file each, run by `pnpm --filter @foyer/client check-ios-simulator` on the booted iPad simulator, against the installed development build, the local backend and Expo's development server. They need a Mac: [Development](../../../docs/development.md#the-ipad-simulator) explains how to run the app on the simulator and start what the flows need. Run them for any change to code only the iPad runs, such as the Keychain or typing. Without a Mac, you can start them on [one of GitHub's](../../../docs/development.md#on-githubs-macs) when a change is worth it.

## Writing a flow

- **Starting:** `steps/open-with-pages.yaml` opens the app afresh from Expo's server, signs in without Google as `you@example.com`, and shows Today with the made-up pages. Settings adds them again each time it's asked, so the step adds them only when Today doesn't have them. It unticks the tasks that flows tick, "Pay the plumber", "Order the goose" and "Wrap the small presents". `steps/open.yaml` stops on the sign-in screen. Only development builds can sign in without Google.
- **Opening the app again** with what it keeps: `steps/open-again.yaml`.
- **Addresses:** a flow that opens the app itself opens it from `${EXPO_SERVER}`, and a script that calls the local backend calls it at `${BACKEND}`: `run.sh` gives both, since another checkout can hold their usual ports.
- **Finding things:** by their text or accessibility label, as with the web checks. Save what a flow shows with `takeScreenshot`, named like the web checks' screenshots, such as `today-ipad`.
- **Waiting:** every wait counts from the last tap or launch, not from when it starts, and `assertVisible` has 17 seconds. So when something slow comes first, wait for what follows it with `extendedWaitUntil` and as long a `timeout`, as `offline.yaml` does once it opens the app again.
- **A message** goes after 5 seconds, which finding its "Undo" can outlast on a slow Mac: tap it by its point, as `moving.yaml` does.
- **Together:** the flows share one household, so what one leaves behind, such as an event on Today, is there for the next. Put back what you change.
- **Points on the screen,** such as where a flow drags a row, are those of the iPad Pro 11-inch held upright, and the flow says so. Read a thing's place from the elements' bounds with `maestro hierarchy` when a layout moves it.
- **Part of what's found:** give `tapOn` a `point` beside its `text` when something else lies over the middle, as an all-day bar does over its day's heading.
- **Holding and dragging:** a `swipe` that takes 50 ms or more for each point it covers rests long enough on what it starts on to lift it, then drags it, such as 5000 ms for a row's place. Give its points as whole numbers. A quicker swipe scrolls, or goes back.
- **Typing:** a tap on a line's words puts the caret in them. A tap on an item's row opens its page, but puts the caret in its name while someone types on the page: open it then by its arrow, "Open" and its name. Every field has the label of its row's kind, such as "Heading", so tap a kind in the "/" list by all it says, "H, Heading".
- **A keyboard's keys:** Maestro can't hold ⌘, ⌥ or ⇧. Press those keys by hand, with the simulator's **I/O > Input > Send Keyboard Input to Device** on, so that it doesn't take them itself. Run the flows first: once such keys reach a simulator, it no longer shows the keyboard on its screen, until it's erased.
- **The iPad's photo picker** is an app of its own, so Maestro finds nothing in it, and taps before it has drawn its photos do nothing: tap its points, and again until the photo is on the page, as `moving.yaml` does. Every simulator comes with photos. The picker's points depend on the iPadOS, whose version `run.sh` gives as `${IPADOS}`, such as `26.5`.

## Offline, sessions and Google

- **Offline:** `- runScript: {file: steps/take-offline.js, env: {SECONDS: 120}}` has the local backend refuse `you@example.com`'s sync connections for that long, and `SECONDS: 0` brings the iPad back, which the flow's `onFlowComplete` also runs, so that a flow that fails offline doesn't leave the flows after it offline too. The menu's "Offline" shows while the app is. Back online, the iPad connects at its next try, within half a minute, so wait that long for "Offline" to go (`offline.yaml`).
- **Ending the session,** as signing out on every device would: `steps/end-sessions.js`.
- **What others add:** `steps/connect-app.js` connects an app, and the steps after it add things as it: `steps/add-above.js`, tasks above a line of a space (`held-line.yaml`), and `steps/add-today.js`, a task and an event at an hour of today (`long-names.yaml`). `steps/take-away.js` deletes them, which the flow's `onFlowComplete` runs.
- **Google Calendar:** `steps/connect-google.js` connects the member to the fake Google without its page, and `steps/add-in-google.js` adds the event `TITLE`, today at 12:00, to their calendar there. Foyer reads it within a minute.
