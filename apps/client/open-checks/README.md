# Open checks

Playwright measurements of how long the web app takes to open, run by `pnpm --filter @foyer/client check-open`. It exports the web app as deploys do, with its service worker, serves it as the deployed Worker does, and signs in. Then it opens the app in a phone's viewport with the page's main thread slowed 4×, about a phone's speed, on two networks that Chrome emulates: good 4G, with 80 ms to the server and back and 10 Mbps down, and a weak signal, with 150 ms and 1.6 Mbps. [Development](../../../docs/development.md#checking-the-app) explains its backend.

It reports and never fails. CI doesn't run it, and its numbers depend on the computer, so what a run says is only worth comparing with `main` measured in the same run.

## Comparing a change with main

```bash
git fetch origin main
```

```bash
OPEN_AGAINST=origin/main pnpm --filter @foyer/client check-open open-checks/documents
```

`OPEN_AGAINST` takes any commit, and `open-checks/documents` keeps the run to the new app. The check copies that commit's files to a temporary folder, installs and exports them there, and starts a backend of its own for it, from its own code, beside this checkout's. This checkout is measured as its files are, committed or not. The folder is deleted when the run ends.

Each open is made six times in both versions, one right after the other, and they take turns at going first, so whatever slows the computer slows both. The table then has a row for each number, with the median in each version and two differences, where more than 0 means this checkout takes longer, or downloads more:

- **difference:** between the medians, which is what people usually get.
- **difference of lowest:** between the fastest open of each, which other work on the computer changes much less.

Single opens vary a lot, so the same code on both sides comes out apart too. In two such runs in a cloud session, the new app's page showed up to 100 ms apart by the medians and 70 ms by the lowest. Today's app, measured once, came out up to 330 ms and 210 ms apart. A difference no larger than that says nothing: make more opens, with `OPEN_REPEATS=12`, to see a smaller one.

- **Bring your branch up to date with `main` first.** Otherwise what `main` has gained since counts as a difference too.
- **Keep the computer free of other work,** such as tests or a build, while it runs.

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

An open that doesn't get there within two minutes fails, with the page's errors. Each open is kept as a line of `results/opens.jsonl`, with the version it opened. `OPEN_REPEATS=5` makes each open five times. Arguments go to `playwright test`, such as `--grep "weak signal"`.

## The new app

`documents/opening.open.ts` opens the new app at its own address, and its table comes after today's app's. It makes the same three opens, and times one thing past the first paint: **page shows**, until the member's page is there. Run only it with `check-open open-checks/documents`.

`measure.ts` makes and times an app's opens, and knows neither app: what's particular to today's app is in `open.ts`. `versions.ts` says which versions a run opens.

## What it doesn't see

It opens a household with nothing in it, so it doesn't count drawing a household's pages. Chrome keeps compiled WebAssembly between opens, so CanvasKit compiles once. Safari may not, so iPhones can take longer to re-open than it measures. Without a GPU, as in a cloud session, Chromium draws pages in software, which is slower than a phone, so compare with `main` there too.
