# The iPad simulator

How to run the iPad app on a simulator, and the Maestro flows that check it there, one `.yaml` file each.

## Run the app

On a Mac with Xcode 26 or later and CocoaPods, start [the backend](../../server/README.md#run-it-locally), then:

```bash
pnpm --filter @foyer/client ios
```

It builds the app, installs it on a simulator and opens it from Expo's development server. Changes to the JavaScript reach it from there. Build again after changing native code or `app.json`.

- **Sign in** with "Sign in without Google", which only development builds have.
- **If it stops with "Not authorized to send Apple events to System Events",** allow your terminal in System Settings, under **Privacy & Security > Automation**. The app is already installed, so `pnpm --filter @foyer/client start` starts Expo's server alone.
- **`EXPO_PUBLIC_IPAD_TRIAL=1`** builds the app as [a trial](../scripts/README.md#try-a-preview) has it.

## Run the flows

With the app running as above, on the iPad Pro 11-inch, held upright:

```bash
pnpm --filter @foyer/client check-ios-simulator
```

Add `ios-checks/offline.yaml` to run only that flow, or `--device <udid> ios-checks` to choose between simulators. Screenshots go in `screenshots/`, and what failed in `results/`. `./scripts/setup.sh` installs Maestro.

[Beside another checkout](../README.md#check-it), use a simulator of its own, and give the backend and Expo's server ports of their own with `EXPO_PUBLIC_BACKEND_URL` and `RCT_METRO_PORT`, for the app and for the flows alike.

## Without a Mac

The iPad app workflow runs every flow on one of GitHub's Macs, which are free for public repositories. It takes about 40 minutes, so nothing starts it by itself. Push the branch, then start it from the repository's Actions tab, or with:

```bash
gh api -X POST repos/<owner>/foyer/actions/workflows/ipad.yml/dispatches -f ref=<branch>
```

It says how each flow went on the run's page and on the branch's pull request, with a link to the screenshots and logs. If GitHub has no Mac free, start it again.

To download the screenshots in a cloud session, use the number that ends the link. The environment has to allow the host that GitHub keeps them on, which the error names:

```bash
gh api repos/<owner>/foyer/actions/artifacts/<number>/zip > /tmp/ipad-pictures.zip
```

## Writing a flow

- **Start with a step from `steps/`:** `open-with-pages.yaml` signs in and shows Today with the made-up pages, `open.yaml` stops at the sign-in screen, and `open-again.yaml` opens the app with what it keeps.
- **Put back what you change.** The flows share one household, the one you try the app in.
- **Find things by their text or label.** Every field has the label of its row's kind, such as "Heading".
- **Points are whole numbers on the iPad Pro 11-inch,** held upright. `maestro hierarchy` gives a thing's place. Give `tapOn` a `point` beside its `text` when something lies over its middle.
- **For a flow [Android](../android-checks/README.md) can run too,** such as `typing.yaml`, open the menu with `open-menu.yaml`, which a phone keeps closed, and give every point as a share of what's tapped, beside its `text`. While someone types in a row, its arrow lies at the end of its field: tap past a line's words at 70% of it.
- **Every wait counts from the last tap or launch.** `assertVisible` has 17 seconds, so after something slow, use `extendedWaitUntil` with a long `timeout`.
- **To hold and drag,** `swipe` for 50 ms or more for each point it covers, such as 5000 ms for a row. A quicker one scrolls.
- **Tapping an item's row opens its page,** except while someone types there, when it puts the caret in its name: tap its arrow then.
- **A message goes after 5 seconds,** which finding its "Undo" can outlast: tap its point.
- **The photo picker is an app of its own,** where Maestro finds nothing: tap its points until the photo is on the page, as `moving.yaml` does.
- **Maestro can't hold ⌘, ⌥ or ⇧.** Try those by hand, with the simulator's **I/O > Input > Send Keyboard Input to Device** on, after the flows: the simulator then no longer shows its keyboard until it's erased.
- **The keyboard never corrects what Maestro types,** even at a space. Take the word it offers by its text, as `typing.yaml` does, and try a correction taken with a space or by moving on by hand.
- **Maestro can't paste.** Its `pasteText` types the words, and `xcrun simctl pbcopy` doesn't reach the simulator's clipboard with Xcode 27. Try pasting several lines by hand, copied in another app.

To stand in for the world outside, `steps/` also has:

- **`take-offline.js`** takes the member's devices offline for `SECONDS`. Run it with `0` in `onFlowComplete`, so a failed flow doesn't leave the next ones offline. Coming back can take half a minute.
- **`end-sessions.js`** signs the member out everywhere.
- **`connect-google.js`** and **`add-in-google.js`** connect the fake Google and add an event there, which Foyer reads within a minute.
- **`connect-app.js`,** then **`add-above.js`** or **`add-today.js`,** adds things as someone else would, and **`take-away.js`** deletes them.
- **`add-page.js`** adds a page of the flow's own, which `take-away.js` deletes too, and **`page-says.js`** fails unless the page says what it should, as the backend has it.
