# Open checks

Playwright measurements of how long the web app takes to open, run by `pnpm --filter @foyer/client check-open`. It exports the web app as deploys do, with its service worker, serves it as the deployed Worker does, and signs in. Then it opens the app in a phone's viewport with the page's main thread slowed 4×, about a phone's speed, on two networks that Chrome emulates: good 4G, with 80 ms to the server and back and 10 Mbps down, and a weak signal, with 150 ms and 1.6 Mbps. [Development](../../../docs/development.md#checking-the-app) explains its backend.

It reports and never fails. CI doesn't run it, and its numbers depend on the computer: compare a change against `main` on the same computer, one run after the other, with nothing else busy.

## What it measures

On each network, it signs in with nothing kept and makes three opens, one after the other:

- **first open:** the first visit, which downloads everything. Then it waits until the service worker has kept the app's files.
- **re-open:** from the files the service worker keeps and the member the app keeps, as an installed app opens.
- **offline open:** the same, with no connection.

In each, it opens today's app's capture as soon as the Capture button shows, types a task's title, and waits for CanvasKit if it hasn't loaded yet. It does this three times, each from a new sign-in, and the table at the end gives the median of each open, in milliseconds from asking for the page:

- **first paint:** until the page first paints anything, which is the surface's colour that `public/index.html` gives the page before the app's code runs.
- **Capture shows:** until the Capture button is on the page.
- **can add a task:** until the capture's Add button can add the typed title.
- **CanvasKit loaded:** until CanvasKit, which Skia draws with, has loaded, from the `CanvasKit loaded` mark that `index.web.tsx` sets.
- **downloaded KB:** what the page downloaded by then, compressed as it came. Files the service worker answers with count nothing.

An open that doesn't get there within two minutes fails, with the page's errors. Each open is kept as a line of `results/opens.jsonl`. `OPEN_REPEATS=5` makes each open five times. Arguments go to `playwright test`, such as `--grep "weak signal"`.

## The new app

`documents/opening.open.ts` opens the new app at its own address, and its table comes after today's app's. The new app keeps no files yet, so it makes only the first open, and times one thing past the first paint: **page shows**, until the member's page is there. Run only it with `check-open open-checks/documents`.

`measure.ts` makes and times an app's opens, and knows neither app: what's particular to today's app is in `open.ts`.

## What it doesn't see

It opens a household with nothing in it, so it doesn't count drawing a household's pages. Chrome keeps compiled WebAssembly between opens, so CanvasKit compiles once. Safari may not, so iPhones can take longer to re-open than it measures. Without a GPU, as in a cloud session, Chromium draws pages in software, which is slower than a phone: compare against `main` there too.
