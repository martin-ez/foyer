# The app

One Expo app, for the web and as a native iPad app. Phones use the web app, installed on the home screen. [AGENTS.md](AGENTS.md) holds the rules for changing it.

## How it works

- **It opens from its own copy** (`src/sync/`): everything its person can see, in IndexedDB on the web and SQLite on the iPad. Views never wait for the network, and what someone does shows at once and is sent when it can be ([why](../../decisions/what-do-devices-keep-offline.md)).
- **What someone does becomes changes** through the rules in [`@foyer/shared`](../../packages/shared/README.md), which the backend uses too. `src/household/` lays the unsent ones over the copy, and views read the result.
- **The frame holds the views** (`src/frame/`): the menu, and one page on a phone or several side by side on a wider screen. Each kind of view has a folder of its own, such as `src/calendar/` and `src/budget/`. Writing in a document is in `src/writing/`, and holding and dragging in `src/moving/`.
- **The design lives in [`src/design/`](src/design/README.md):** its principles, every colour, size and move, and the parts views are built from.
- **The iPad and the web share the screens** ([why](../../decisions/how-do-the-web-and-the-ipad-share-an-app.md)). What only one of them can do is in a pair of files, `part.web.ts` and `part.ts`, with a `part.android.ts` where Android differs from the iPad. The native code is in [`modules/documents/`](modules/documents/README.md), which says what Android has of it.
- **The web app keeps its files too,** with `service-worker.js`, so it opens without a connection. A new deploy downloads in the background, and takes over the next time the app is out of sight ([why](../../decisions/how-do-changes-reach-the-household.md)).

## Run it

- **The web app:** `pnpm --filter @foyer/client web`, beside [the backend](../server/README.md#run-it-locally). Open it at the backend's address, `http://localhost:8787`.
- **The iPad app on a simulator:** `pnpm --filter @foyer/client ios`, [on a Mac](ios-checks/README.md).
- **The iPad app on an iPad:** [from a Mac too](scripts/README.md).
- **The native app on Android,** which can only be typed in so far: `pnpm --filter @foyer/client android`, [on an emulator or a phone](android-checks/README.md).

The web app calls the backend it's served from. The iPad app calls the one in `EXPO_PUBLIC_BACKEND_URL` when it's built, or the local one.

## Check it

`pnpm --filter @foyer/client test` runs the unit tests, in `test/`. The checks below try the app as a whole. CI doesn't run them, so run the one that fits a change, each as `pnpm --filter @foyer/client <check>`:

| Check | What it answers | Run it for a change to | Takes |
| --- | --- | --- | --- |
| [`check-web <files>`](web-checks/README.md) | Does this flow still work, in an iPad's and a phone's viewport? | A flow it covers | Minutes |
| [`check-motion`](motion-checks/README.md) | Does any move stutter, or answer late? | How something moves, or what renders as it does | 10 min |
| [`check-open`](open-checks/README.md) | How long does the web app take to open on a phone, next to `main`? | What loads or runs as the app opens | 4 min |
| [`check-web-export`](web-checks/README.md#export-checks) | Does the web app work as deploys export and serve it? | How it's built, loaded or served | 1 min |
| `check-ios-bundle` | Does the iPad app's code build? Needs no Mac | The app's code, its dependencies or `app.json` | 1 min |
| [`check-ios-simulator`](ios-checks/README.md) | Does the iPad app work? | Code only the iPad runs | Minutes on a Mac |
| [`check-android-emulator`](android-checks/README.md) | Can the native app on Android be typed in? | Typing, or code only Android runs | Minutes |
| [On real devices](device-checks/README.md) | Does it work on real devices, with real Google accounts? | A release you want to be sure of | By hand |

The checks in a browser use Playwright's Chromium, which `pnpm --filter @foyer/client exec playwright install chromium` downloads once.

**If a run is stopped,** its backend can go on running, and the next run then says its port is already used. Stop it by its port, 8788 for `check-web`, 8789 for `check-web-export`, 8790 for `check-motion`, and 8791 and 8792 for `check-open`:

```bash
pkill -f -- '--port [8]788'
```

**Beside another checkout** on the same computer, give yours ports of its own, or a check can run the other's code without a sign of it:

```bash
RCT_METRO_PORT=8091 CHECKS_BACKEND_PORT=8798 pnpm --filter @foyer/client check-web writing
```

`RCT_METRO_PORT` is Expo's development server, 8081 otherwise, and `CHECKS_BACKEND_PORT` the backend that a check starts for itself.

## Packages

A package that needs React Native or Expo has to fit the app's Expo SDK, so `expo install` picks its version:

```bash
pnpm --filter @foyer/client exec expo install expo-crypto
```

To update them all:

```bash
pnpm --filter @foyer/client exec expo install --fix
pnpm peers check
```

If `pnpm peers check` names `@react-native/metro-config`, it's still at the old React Native's version:

1. In `pnpm-workspace.yaml`, add it to `overrides` with the version of `react-native` in `package.json`, and run `pnpm install`.
2. Take `overrides` out of `pnpm-workspace.yaml` and `pnpm-lock.yaml` together, without installing in between, which would move it to the newest version.
3. Run `pnpm install --frozen-lockfile`, then `pnpm peers check` again.
