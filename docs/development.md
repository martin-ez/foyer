# Development

Foyer is a pnpm workspace with apps in `apps/` and shared code in `packages/`:

- `apps/client`: the Expo app, built as a native iPad app and as a web app. Pages are drawn with React Native Skia.
- `apps/server`: the backend, a Cloudflare Worker with one Durable Object per household.
- `packages/shared`: code used by both, including the contracts between them. The contracts are Protocol Buffers in `proto/`. The TypeScript for them is generated into `src/gen/` when the dependencies are installed, and git ignores it.

A new Foyer, built around documents, is being made beside today's, as [its decision record](../decisions/how-is-foyer-being-rebuilt-around-documents.md) explains. Its code is in folders named `documents` in all three, and it opens at `/new`. A household starts empty there: **Settings > Add made-up pages** in its menu fills it with something to look at and write in. Settings shows it only at a local address, such as `http://localhost:8787`, never on a deployed Foyer or a preview.

Run `./scripts/setup.sh` to install pnpm if it's missing, then the dependencies. pnpm is installed with npm, so when it's missing the script first installs the Node major version in `.nvmrc`, with nvm when you have it, and otherwise from nodejs.org into `~/.local`. On macOS, it also installs Maestro, which checks the iPad app on the simulator, into `~/.local`, with the Java it runs on unless Java 17 or newer is already installed.

pnpm runs the project's scripts, and the tools they start, on the Node version that `devEngines.runtime` in `package.json` pins. `pnpm install` downloads that version into `node_modules`, so the Node your shell finds first doesn't matter. Cloud sessions, for example, come with Node 22. `pnpm exec node` runs the pinned version. If an install skips the download, `engineStrict` in `pnpm-workspace.yaml` makes it fail on any Node older than `engines` in `package.json`. To move to another Node version, change `.nvmrc`, `engines` and `devEngines.runtime` together, then run `pnpm install`. CI fails when `.nvmrc` isn't the major version of `devEngines.runtime`, or `engines` isn't its minimum. `.nvmrc` is the Node that CI and Cloudflare's builds run pnpm on. Recording the new version in `pnpm-lock.yaml` needs `nodejs.org` and `unofficial-builds.nodejs.org`.

After that:

- `pnpm --filter @foyer/server dev` runs the backend locally, at `http://localhost:8787`. The local backend reads its secrets and settings, such as the emails that may sign in, from `apps/server/.dev.vars`, which git ignores: copy `apps/server/.dev.vars.example` there and fill it in. The optional secrets, such as `RESTORE_TOKEN`, only reach a backend started with this script, since Wrangler on its own ignores them.
- The local household keeps what it stores in `apps/server/.wrangler/state`, and records which storage changes in `apps/server/src/migrations.ts` it ran by their place in that list. After merging `main` into a branch that added a storage change, the branch's change can move later in the list, behind one `main` added meanwhile, and the local household runs it again. The local backend then answers every request with an error that names the change that failed. To start the local household afresh, stop the backend, delete `apps/server/.wrangler/state`, which loses everything stored locally, and start it again. Deployed households only ever run what `main` has, so this happens only locally.
- `pnpm --filter @foyer/client web` runs Expo's development server for the web app. Open the web app at the local backend's address, `http://localhost:8787`, which forwards the app's pages to Expo, so that the web app and the backend share one address as they do when deployed.
- `pnpm --filter @foyer/client export-web` exports the web app as static files, into `apps/client/dist`, as deploys do, with the service worker that keeps them on each device, as [Deploying](deploying.md#the-web-app) explains. To try the export at the local backend's address, remove `WEB_APP_DEV_SERVER` from `.dev.vars` and run `pnpm --filter @foyer/server exec wrangler dev`, which serves the export as the deployed Worker does. The browser then keeps the export's files: once the backend forwards to Expo's development server again, the next open shows the export for a moment, then reloads into the development server's app.
- `pnpm --filter @foyer/client ios` builds the iPad app and runs it on a simulator. It needs Xcode and CocoaPods, as [The iPad simulator](#the-ipad-simulator) explains. The iPad app calls the local backend unless `EXPO_PUBLIC_BACKEND_URL` names another one.
- `pnpm generate` writes the TypeScript for the contracts again, unless what's in `src/gen/` was written from the same contracts, Buf configuration and generator versions, so scripts that start at the same moment on up-to-date code, such as `dev` and `web`, leave it untouched. To write it afresh anyway, delete `packages/shared/src/gen/`. `pnpm install` only generates it when it has dependencies to install, so after pulling or switching branches it can be stale. The scripts that run, check or ship the code generate it first, so they never use stale code: `pnpm typecheck` and `pnpm check`; each package's `typecheck` and `test`, and the app's `update-golden-images`, whether run from the root or with `--filter`; the scripts that start the backend and the app, `dev`, `web`, `start` and `ios`; the iPad bundle check; and `export-web`, and the `preview` and `deploy` scripts, which run it first. Run it yourself when a `.proto` file changes while the servers are already running, or for your editor. There is nothing to commit.
- `pnpm check` runs the type checks, linting and formatting checks that CI runs, including Buf's on the contracts, the check that the app's design values are written only where they belong, and the one that keeps the two apps apart.
- `pnpm check-apps-apart` fails when today's app uses the new app's code or the new app uses today's, and names each line that does. The parts both may use, such as signing in, are listed at the top of `scripts/check-apps-apart.mjs`.
- `pnpm --filter @foyer/shared check-breaking` checks that changes to the contracts don't break apps or data made with the contracts on your local `main` branch. CI runs it for every pull request, against the `main` that GitHub merged it into for that run, so running CI again compares with the same `main`.
- `pnpm test` runs the tests that CI runs: unit tests, the comparison of page drawings with their golden images, and the backend's tests in the Workers runtime. It runs one package's tests at a time, because each generates the contracts' TypeScript first, which, when it's out of date, replaces `src/gen/` while another package's tests could be reading it. `pnpm --filter <package> test` runs one package's tests.
  - Wrangler's messages about secrets don't apply to the backend's tests: "Using secrets defined in .dev.vars", or, without `apps/server/.dev.vars`, a warning of missing secrets. The tests' configuration, `apps/server/vitest.config.ts`, sets every setting itself, so none of the file's values reaches them.
  - Lines the Workers runtime prints during the backend's tests don't mean a test failed: `NOSENTRY SQLite alarm …`, when the household's alarm moves while it's due, and a stack of addresses after `Application called deleteAllDurableObjects()`, when a test resets storage while the household is still busy, such as running its alarm. A failed test is listed by name in the summary at the end.
  - A backend test that fakes the date to run the household's alarm starts years ahead, such as in 2036, as the backups' and calendars' tests do. Only `Date` is faked: the Workers runtime runs the alarm on the real clock, so an alarm asked for at a faked time that's already past runs by itself during the test, besides the test's own runs, and can leave the household with no alarm.
- `pnpm update-golden-images` saves the current page drawings as the new golden images, for when a drawing changes on purpose.
- `pnpm --filter @foyer/client check-web`, `pnpm --filter @foyer/client check-web-export`, `pnpm --filter @foyer/client check-motion`, `pnpm --filter @foyer/client check-ios-bundle` and `pnpm --filter @foyer/client check-ios-simulator` check the app as a whole, as [Checking the app](#checking-the-app) explains.

## Adding packages

How to add a package depends on whether its version has to fit the app's Expo SDK:

- **A package that needs React Native or the Expo SDK,** such as `expo-crypto`, is added to the app with `expo install`, which picks the version that works with the app's SDK:

  ```bash
  pnpm --filter @foyer/client exec expo install expo-crypto
  ```

- **Any other package,** such as Vitest, a development tool, or `@connectrpc/connect`, which the app and the backend share, goes in the catalog in `pnpm-workspace.yaml`, so that the whole workspace uses one version. This adds it to the catalog, unless it's already there, and to the package's `package.json` as `catalog:`:

  ```bash
  pnpm --filter @foyer/server add --save-catalog --save-dev vitest
  ```

  Leave out `--save-dev` for a package the code uses as it runs. To update one, change its version in `pnpm-workspace.yaml` and run `pnpm install`.

When Expo's SDK also names a version of a package in the catalog, as it does for TypeScript, add the package to `expo.install.exclude` in `apps/client/package.json`, so that `expo install --check` doesn't ask for the SDK's version instead of the catalog's.

## Checking the app

The tests check pieces of code on their own. More checks look at the app as a whole, to check your work before asking for review. CI runs none of them: they're tools to use when a change calls for one, as `AGENTS.md` and [the web checks' README](../apps/client/web-checks/README.md) say.

- **In a browser:** `pnpm --filter @foyer/client check-web` runs the checks in `apps/client/web-checks/` with Playwright, in Chromium, in an iPad's viewport and a phone's.
  - Run only the checks of the flows a change touches, by their files' names, such as `check-web capture tasks`, which takes a few minutes. Running them all takes over 20 minutes.
  - `check-web web-checks/documents` runs only the new app's checks, and `check-motion motion-checks/documents` and `check-open open-checks/documents` do the same for its moves and its opening.
  - A check whose behaviour doesn't depend on the screen, such as how a change syncs or what a form refuses, is tagged `oneViewport`, from `web-checks/browser.ts`, and runs in the iPad's viewport only. `CHECK_EVERY_VIEWPORT=1` runs those in the phone's viewport too, such as for a screenshot.
  - It generates the contracts' TypeScript first, so the two servers it starts find it up to date and neither replaces it while the other reads it. Then it starts Expo's development server, or reuses one already running, and a backend of its own at `http://localhost:8788`, which keeps a household for each check, empty when the check starts. It never reuses the backend at `http://localhost:8787`, so the household you try the app in stays as it was. The checks' backend keeps its storage in `apps/server/.wrangler/web-checks`, which it empties when it starts, and forwards the app's pages to Expo's server as the usual backend does, so the two can share it.
  - Playwright waits until `http://localhost:8788` answers 200, which it does only once Expo's server is up, and stops the servers it started when it's done. A run fails at the start, saying `http://localhost:8788 is already used`, if something else already listens on 8788, such as another run. Another checkout's run needs [ports of its own](#beside-another-checkout).
  - A run that's stopped before it's done, such as a command that ran out of time, can leave the servers it started running. The next run reuses Expo's server, but fails at the start on the checks' backend. Stop the checks' backend, then check that nothing listens on 8788 any more. The brackets keep `pkill` from matching the shell it runs in, whose own command line holds the pattern:

    ```bash
    pkill -f -- '--port [8]788'
    lsof -nP -iTCP:8788 -sTCP:LISTEN
    ```

  - The checks' backend sets its own settings, so the checks run the same whatever `apps/server/.dev.vars` says, or without one: it lets in the members listed in `apps/client/web-checks/sign-in.ts`, signs them in without Google, and forwards the app's pages to Expo's server at `http://localhost:8081`. The checks sign in as them without Google: most as `you@example.com`, and those that need two people, such as the live lane's, also as `housemate@example.com`.
  - Each check signs in to a household of its own, named after the check's id in its viewport, as [Signing in locally](#signing-in-locally) explains, so no check sees what another made, and they pass in any order. Its members, their spaces, their Google calendars and a member taken off the allowlist stay in that household.
  - The checks save screenshots in `apps/client/web-checks/screenshots/`, such as `first-page-ipad.png`.
  - Arguments after `check-web` go to `playwright test`: `capture` runs only the checks in files whose names hold it, `--grep "dragged sticker"` only the checks whose names match, `--project ipad` only the iPad's viewport, and `--last-failed` only the checks that failed in the last run. Name files before `--project`, which takes every word after it as a viewport: `check-web smoke --project ipad`.
  - A failed check keeps a screenshot in `apps/client/web-checks/results/`. With `--trace retain-on-failure`, it also keeps a trace there: each step the check took, what was on the page at each one, and the page's network requests and console. A check that fails only in a full run can't be traced by running it alone, so add the option to full runs. Each run empties the folder first, so read a failure's trace before running the checks again. Read a trace in a terminal with Playwright's `trace` commands, from `apps/client`:

    ```bash
    pnpm exec playwright trace open web-checks/results/<check>/trace.zip
    pnpm exec playwright trace actions
    pnpm exec playwright trace errors
    pnpm exec playwright trace snapshot <step> --phase before
    pnpm exec playwright trace close
    ```

    `actions` numbers the steps, `snapshot` shows the page's roles and text at one of them, and `requests` and `console` show the rest. On a computer with a screen, `pnpm exec playwright show-trace <trace.zip>` opens the trace in Playwright's trace viewer instead.
  - The first visit waits while Expo builds the app's bundle, which takes up to a minute after the dependencies change.
  - Playwright needs its Chromium. Cloud sessions come with it. On your computer, download it once with `pnpm --filter @foyer/client exec playwright install chromium`.
- **The exported web app:** `pnpm --filter @foyer/client check-web-export` checks the web app as deploys export it, served as the deployed Worker serves it. `check-web` never sees the export: it runs the app on Expo's development server, where some things work differently, such as how a view's file is loaded. It also checks that the app opens from the files its service worker keeps: after a deploy, under an open tab and offline. Run it for changes to how the web app is built, loaded or served. It takes about a minute.
  - It exports the web app twice, into `apps/client/web-export-checks/versions/`: once as deploys do, and once without minifying, so that every file has another name. The second stands in for the version that a deploy replaces under an open tab. It also copies the first without the Inbox view's file, standing in for a deploy that lost one of its files.
  - Its backend, at `http://localhost:8789`, serves the export without Expo's server, with a household for each check, as the web checks' backend has, stored in `apps/server/.wrangler/web-export-checks`, which it empties when it starts. It lets in the web checks' members, and sets the settings it needs itself, so `.dev.vars` doesn't change what it serves.
  - Each check first deploys the version it needs, by replacing the files the backend serves, and waits until the backend has restarted with them, as after a deploy. So the checks run one at a time.
  - The checks are in `apps/client/web-export-checks/`, with their screenshots in `screenshots/` and failures in `results/` there. Arguments after `check-web-export` go to `playwright test`, as with `check-web`.
  - A run that's stopped before it's done can leave its backend running, and the next run then fails at the start. Stop it with `pkill -f -- '--port [8]789'`.
- **How smoothly the web app moves:** `pnpm --filter @foyer/client check-motion` exports the web app as deploys do and measures its moves, such as opening a card or laying a phone's paper over its list: how long each takes to start and to finish, the frames it shows and drops, its worst stutter, and the work on the page's main thread. A move whose worst stutter passes its budget fails, and so does one of the new app's that takes too long to show anything after the touch. Run it for changes to how something moves or to what happens while it moves. [Its README](../apps/client/motion-checks/README.md) explains how to read it, its budgets and how to run it on a phone. It takes about 10 minutes.
  - Its backend, at `http://localhost:8790`, serves the export, with one household for each viewport, filled once as a household's would be, stored in `apps/server/.wrangler/motion-checks`, which it empties when it starts. A stopped run can leave it running: stop it with `pkill -f -- '--port [8]790'`.
- **How long the web app takes to open:** `pnpm --filter @foyer/client check-open` exports the web app as deploys do and opens it in a phone's viewport, at a phone's speed, on good 4G and on a weak signal: the first time, again from what the app keeps, and offline. It reports how long until the Capture button shows, until the capture can add a task and until CanvasKit has loaded, and what each open downloaded. It reports only, and never fails. Run it for changes to what the web app loads or does as it opens, with `OPEN_AGAINST=origin/main` in front to compare them with `main` in the same run, side by side. [Its README](../apps/client/open-checks/README.md) explains how to read it. It takes about 4 minutes. Comparing takes about 4 minutes for the new app alone, and 13 for both apps.
  - Its backend, at `http://localhost:8791`, serves the export, with a household for each network, stored in `apps/server/.wrangler/open-checks`, which it empties when it starts. A stopped run can leave it running: stop it with `pkill -f -- '--port [8]791'`.
  - Compared with `main`, a second backend serves `main`'s web app at `http://localhost:8792`, from a temporary folder that's deleted when the run ends. A stopped run can leave that one running too: stop it with `pkill -f -- '--port [8]792'`.
- **The iPad app's bundle:** `pnpm --filter @foyer/client check-ios-bundle` builds the JavaScript the iPad app runs, today's and the new one's, compiled for Hermes, into a temporary folder that it deletes afterwards. It fails on code that doesn't build for iOS, such as a broken import in a file only the iPad app uses, and needs no Mac. It takes about a minute.

- **On the iPad simulator:** `pnpm --filter @foyer/client check-ios-simulator` runs the Maestro flows in `apps/client/ios-checks/` on the iPad simulator. It needs a Mac, as [The iPad simulator](#the-ipad-simulator) explains.

### Beside another checkout

Another checkout on the same computer, such as another session's worktree, can already hold the usual ports. The web checks and the iPad simulator's use whichever Expo server answers, so they would run that checkout's code instead of yours, with no sign of it, and the checks' own backends can't start. `curl -si http://localhost:8081/status` names the folder that the server there runs, as `X-React-Native-Project-Root`. Give your checkout ports of its own with these variables:

- **`RCT_METRO_PORT`** is the port of Expo's development server, 8081 unless it's set. Expo reads it too: `web`, `start` and `ios` start the server there, and never move to another port by themselves.
- **`CHECKS_BACKEND_PORT`** is the port of the backend that `check-web`, `check-web-export`, `check-motion` or `check-open` starts for itself, 8788 to 8791 in that order unless it's set. When `check-open` compares two versions, the second's backend takes the next port.
- **`EXPO_PUBLIC_BACKEND_URL`** is the address of the local backend that the iPad app calls, `http://localhost:8787` unless it's set. The iPad simulator's checks use the same one.

The web checks need the first two, and the checks of the exported app only the second:

```bash
RCT_METRO_PORT=8091 CHECKS_BACKEND_PORT=8798 pnpm --filter @foyer/client check-web capture
```

The iPad simulator's checks need the first and the last, for Expo's server and for the checks alike, and a simulator of their own, since each has one Foyer installed. Start the backend, then the app, then run the checks:

```bash
pnpm --filter @foyer/server dev --port 8797
```

```bash
RCT_METRO_PORT=8091 EXPO_PUBLIC_BACKEND_URL=http://localhost:8797 pnpm --filter @foyer/client ios --device <udid>
```

```bash
RCT_METRO_PORT=8091 EXPO_PUBLIC_BACKEND_URL=http://localhost:8797 pnpm --filter @foyer/client check-ios-simulator --device <udid> ios-checks
```

To open the web app at that backend's address too, start the backend with `--var WEB_APP_DEV_SERVER:http://localhost:8091` as well.

## The iPad simulator

The iPad app runs on the simulator only on a Mac with Xcode and CocoaPods, so cloud sessions can't run it, and the bundle check is the closest they get. It builds with Xcode 27 or later, whose iOS 27 SDK has the recognizer that reads handwriting in fields.

- **Running the app:** start the local backend with `pnpm --filter @foyer/server dev`, then run `pnpm --filter @foyer/client ios`. It builds the app's development build, installs it on an iPad simulator, starts Expo's development server at `http://localhost:8081`, and opens the app from it. The first build takes several minutes. Changes to the JavaScript reach the app from Expo's server; build again after changing native code, such as a library with native code, or `app.json`.
  - `EXPO_PUBLIC_IPAD_APP=new pnpm --filter @foyer/client ios` runs the new app in place of today's. Run the checks with the same variable, and with `ios-checks/documents`, which holds the new app's flows. [Its flows for the switch](../apps/client/ios-checks/README.md#the-switchs-flows) use both apps and need a second Expo server. Delete `apps/client/ios/` when changing from one app to the other: only the new one follows the iPad's light and dark, which is set there.
  - Add `EXPO_PUBLIC_IPAD_TRIAL=1` for the new app as [the trial week](installing.md#the-trial-week) has it, which keeps everything on the iPad under names of its own.
  - The command brings the Simulator forward with AppleScript, which needs permission to control System Events. Without it, the command stops with "Not authorized to send Apple events to System Events" once the app is installed, taking Expo's server with it. Allow the app you run it from in System Settings, under Privacy & Security and then Automation, or start Expo's server on its own with `pnpm --filter @foyer/client start`: the app stays installed.
- **Signing in:** in development builds, the sign-in screen also offers "Sign in without Google", as the email typed beside it, `you@example.com` at first. It opens the local backend's `/auth/dev?email=…&app=ipad` in the system's sign-in sheet, which returns to the app at `foyer://signed-in`, as signing in with Google does. It works only against a local backend, as [Signing in locally](#signing-in-locally) explains, and release builds don't offer it.
- **The checks:** `pnpm --filter @foyer/client check-ios-simulator` runs the Maestro flows in `apps/client/ios-checks/` on the booted iPad simulator, against the app installed there, the local backend and Expo's development server. Start all three first, as above: it stops at once if one of them isn't there. Run them on the iPad Pro 11-inch, held upright: the flows that draw on a page or tap it are laid out for its screen.
  - Each flow opens the app from Expo's server, with nothing kept from earlier runs. The flows sign in without Google in the household you try the app in, as `you@example.com` or `housemate@example.com`, so `HOUSEHOLD_MEMBERS` in `.dev.vars` must list both, as `.dev.vars.example` does. Each flow takes about 10 seconds once Expo's server has built the app's bundle.
  - It saves screenshots in `apps/client/ios-checks/screenshots/`, such as `first-page-ipad.png`, and Maestro's results in `apps/client/ios-checks/results/`, where a failed flow keeps a screenshot and the elements on the screen at the step that failed. Each run empties both folders first.
  - Arguments after `check-ios-simulator` go to `maestro test` in place of the folder of flows: `ios-checks/smoke.yaml` runs only that flow. With more than one simulator booted, choose one with `--device <udid> ios-checks`.
  - `./scripts/setup.sh` installs Maestro. Its first run on a simulator also installs its driver there, which takes longer.
- **Drawing:** the simulator has no Apple Pencil, so iPadOS's palette of the Pencil's tools shows over every open page in it. Beside its tools, a switch, Draw with the mouse, lets the mouse and Maestro's swipes draw and erase, while the page doesn't move with them. Turn it off to move the page again. With it on, the mouse also writes in fields, which a simulator on iPadOS 27 reads. How ink looks and feels under a real Pencil, such as its lag, can only be checked on an iPad.

## Recording stroke fixtures

Stroke fixtures are real Apple Pencil strokes that checks and tests add to pages, in `packages/shared/test/fixtures/strokes/`, as [the web checks' README](../apps/client/web-checks/README.md#stroke-fixtures) explains. Recording one needs a Mac and an iPad with an Apple Pencil, on the same network. The iPad runs the development build against the local backend, which it reaches through the Mac's name on the network, such as `my-mac.local`, shown in System Settings, under General and then Sharing.

1. **Start the local backend on the network**, so the iPad can reach it: `pnpm --filter @foyer/server dev --ip 0.0.0.0`. It's usually reachable only from the Mac.
2. **Start Expo's server with the iPad app calling the Mac:** `EXPO_PUBLIC_BACKEND_URL=http://my-mac.local:8787 pnpm --filter @foyer/client start --clear`. Start it again without the variable once you're done, so the simulator calls `localhost` again.
3. **Open the development build on the iPad** from Expo's server. To install it there, connect the iPad and run `pnpm --filter @foyer/client ios --device` once.
4. **Sign in:** run `pnpm sign-in-ipad`, which signs in without Google at `localhost`, as `you@example.com` unless you name another email, and prints a QR code. Scan it with the iPad's camera within a minute, and open it in Foyer. Keep the command running until you've signed in, since the code stops working soon after it stops. Sign-in without Google only answers at `localhost`, so this is how a real iPad signs in to the local backend.
5. **Write on a page with the Pencil**, such as today's day page. The repository is public: write only neutral content, such as "The quick brown fox" or a scribble, never a signature or anything personal.
6. **Save it:** run `pnpm record-strokes <name>`, such as `pnpm record-strokes circle-and-scribble`. It saves the strokes left on the page someone drew on last, unless you add a page's id after the name, and lists the fixture in `index.ts` beside it. Saving the same name again replaces the fixture.
7. **Draw its golden image** with `pnpm update-golden-images`, look at `apps/client/test/golden-images/stroke-fixture-<name>.png`, and commit it with the fixture and `index.ts`.

## Cloud sessions

Most work on Foyer happens in Claude Code cloud sessions. Their environment's setup script runs `./scripts/setup.sh` and copies `apps/server/.dev.vars.example` to `apps/server/.dev.vars`, so a session starts with the dependencies installed and can sign in without Google as `you@example.com`.

A cloud session runs the backend, Expo's development server, `pnpm check`, `pnpm test` and both of the checks above. It can't run the iPad simulator, which needs macOS. It can't deploy the preview itself, since the session's proxy puts the saved Cloudflare token in place of the one Wrangler uploads the web app's files with, and Cloudflare refuses them: add the `preview` label to the pull request instead, as [Deploying](deploying.md#previewing-a-branch) explains. The preview has no sign-in without Google, so agents can't sign in there.

- **Playwright** launches the Chromium in `/opt/pw-browsers`, which `PLAYWRIGHT_BROWSERS_PATH` points to. It can't download browsers there. The Playwright version in the workspace catalog is the one cloud sessions come with. If they move to a version whose Chromium differs, the config launches theirs rather than fail; move the catalog to the new version to match.
- **The servers** keep running between commands when started in the background, with their output in files:

  ```bash
  nohup pnpm --filter @foyer/server dev > /tmp/foyer-server.log 2>&1 &
  nohup pnpm --filter @foyer/client web > /tmp/foyer-web.log 2>&1 &
  ```

  The backend answers 500 until Expo's development server is ready. Then sign in at `http://localhost:8787/auth/dev?email=you@example.com`. The web checks reuse Expo's server, and start a backend of their own beside this one.
- **The web checks:** run only the checks of the flows a change touches, by their files' names. A full run in a session takes over 20 minutes, longer than a command may run in the foreground, which stops it without printing a result. If a run is stopped anyway, stop the backend it left running before the next one, as [Checking the app](#checking-the-app) says.
- **The running app:** while the session is open, the agent can tell the Claude app that the web app is on port 8787, and you can open it from there.

### Sharing screenshots

Screenshots go on the `screenshots` branch, which is never merged. Each pull request gets a folder there, `pr-<number>/`, linked from a comment on it. The images are public, like the code, so they show only development data. The branch can be deleted at any time.

When a pull request is merged or closed, the Screenshots workflow deletes its folder. Its comments keep showing the images, because they link to the commit that added them.

Share only the screenshots that show what the change does, not every one the checks take. Commit them to the pull request's folder from a separate worktree, so your checkout stays on its branch:

```bash
git fetch origin screenshots
git worktree add --detach /tmp/foyer-screenshots FETCH_HEAD
mkdir -p /tmp/foyer-screenshots/pr-123
cp apps/client/web-checks/screenshots/first-page-*.png /tmp/foyer-screenshots/pr-123/
git -C /tmp/foyer-screenshots add pr-123
git -C /tmp/foyer-screenshots commit -m "Screenshots for pull request 123"
git -C /tmp/foyer-screenshots push origin HEAD:screenshots
git -C /tmp/foyer-screenshots rev-parse HEAD
git worktree remove /tmp/foyer-screenshots
```

Then comment on the pull request with the images and what was checked. Link each image by the commit that `rev-parse` printed, such as `https://raw.githubusercontent.com/martin-ez/foyer/<commit>/pr-123/first-page-ipad.png`, so the comment keeps showing these images after later screenshots replace them.

Pictures of the design boards go in the branch's `design/` folder, which the workflow leaves alone. The issues that build the design link them in the same way, by the commit that added them, so a picture replaced later doesn't change an issue that was written against the one before.

## Signing in locally

Signing in with Google needs a Google OAuth client, set in `apps/server/.dev.vars` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, as [Google sign-in](deploying.md#google-sign-in) explains. Without one, open `http://localhost:8787/auth/dev?email=you@example.com` to sign in as an email on the allowlist, which works while `.dev.vars` sets `DEV_SIGN_IN=1`. Add `&return=/new` to return to the new app, or to any other of the web app's pages. Add `&app=ipad` to return to the iPad app instead, at `foyer://signed-in`, as the iPad app's development builds do, which [The iPad simulator](#the-ipad-simulator) explains.

Add `&household=<name>` to sign in to another household of the local backend, named in letters, digits and hyphens, which starts empty, as each web check does. The backend sets a cookie naming it beside the session's, and the session's calls, its sync connection and the routes below then reach that household, until someone signs in on that browser without `household`. The routes below also take `household` themselves. The iPad app only signs in to the one household.

To have a member leave the household without editing `.dev.vars` and restarting, send a POST to `http://localhost:8787/auth/dev/remove-from-allowlist?email=…`, such as with `curl -X POST`. The backend then treats that email as taken out of `HOUSEHOLD_MEMBERS` until it restarts: the member can't sign in, and the household disconnects their Google account and hands the shared spaces' calendars they held to another member at once.

To take a member's devices offline without stopping the backend, send a POST to `http://localhost:8787/auth/dev/take-offline?email=…&seconds=…`. The household closes the member's sync connections and refuses new ones for that many seconds, as a backend that can't be reached would, in both apps, so their devices work offline and keep their changes until then. `seconds=0` lets them connect again at once, and they do at their next try, within half a minute. Restarting the backend also ends it.

To end a member's sessions, as if they had signed out on each of their devices, send a POST to `http://localhost:8787/auth/dev/end-sessions?email=…`. Their open devices then ask them to sign in again, at once or when they next connect.

## Connecting Google Calendar locally

While `.dev.vars` sets `DEV_SIGN_IN=1`, connecting Google Calendar uses a fake Google, in `apps/server/src/fake-google.ts`, instead of Google, even when `.dev.vars` sets a Google client. "Connect Google Calendar" opens its page at `http://localhost:8787/auth/dev/google`, which offers to continue as the member's own account, as another account, or without calendar access, and to cancel, and returns as Google would. When Foyer asks to read the member's other calendars, it also offers to continue without them. The fake keeps the calendars it makes, and their events, in memory, so they're forgotten when the backend restarts, and the household then makes each space's calendar again and writes its events back into it. The backend's tests connect to the same fake, and can make it fail, revoke a member's access, change events or refuse changes to them.

To change events as if in Google Calendar, open the fake's calendars at `http://localhost:8787/auth/dev/google/calendar`. It lists the calendars the household you're signed in to made, each with its account and time zone, and its events, and can add an event, change an event's title, delete an event, delete a calendar, or drop a calendar's sync tokens. As in Google, a deleted calendar still answers for a minute, as if only its events were deleted. Above them, it lists each account that holds one of them, with a button that stops accepting the access that account gave Foyer, as when someone removes Foyer's access in their Google account: the household notices at its next read, and the member must reconnect Google Calendar. An all-day event's end there is the day after its last day, as in Google. An event added with a rule in Repeats, such as `FREQ=WEEKLY;BYDAY=TU` or `FREQ=DAILY;COUNT=5`, is a repeating series, which the household makes an event of for each of its days, and changing its title or deleting it changes the whole series. An occurrence changed or deleted on its own, in Foyer or on the page, is listed as an event of its own, and changing or deleting it there changes only it. The household reads every calendar's changes as soon as a device connects, then every minute while one is connected, so a change made there reaches the app within a minute, or at once when the app is reloaded. Each account can also be given a calendar Foyer didn't make, as the calendars of a member's work or a team's fixtures, to show among their other calendars: one marked "Only when busy" stands in for a calendar shared with them that shows only when its owner is busy. Its events are added the same way, and the household reads it every 5 minutes while a device is connected.

In the new app, a household can't turn Google Calendar on until the last step of [the switch](switching.md) has. To try it locally without switching, sign in and open `http://localhost:8787/auth/dev/allow-google-calendar`, which lets the household you're signed in to turn it on and returns to the new app's Settings, where its switch then shows. Add `?allowed=no` to take that back. It uses the same fake Google, with one calendar called Foyer for each person, which their devices follow in the same time as today's app does. The fake forgets its calendars when the backend restarts, and the new app then takes that person's Foyer calendar as deleted in Google and turns their switch off. To connect a member without Google's page, such as for a device that isn't a browser, send a POST to `http://localhost:8787/auth/dev/connect-google-calendar?email=…`, which also lets the household turn it on. Add `&time-zone=…`, such as `Europe/Madrid`, for the time zone of their calendar. To see what someone sees while Google won't make their Foyer calendar, choose **Refuse new calendars** at `http://localhost:8787/auth/dev/google/calendar` before they turn it on.
