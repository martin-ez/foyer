# Open checks

Playwright measurements of how long the web app takes to open on a phone, next to another version:

```bash
git fetch origin main
OPEN_AGAINST=origin/main pnpm --filter @foyer/client check-open
```

It opens each version, as deploys export it, at about a phone's speed, on good 4G and on a weak signal: the first time, again from what the device keeps, and offline. It only reports: how fast an open is never fails it. Without `OPEN_AGAINST`, it measures your checkout alone.

## Reading the numbers

- **first paint:** until the page shows anything, which is only its colour.
- **page shows:** until the member's page is there.
- **downloaded KB:** what it had downloaded by then. What the service worker answers counts nothing.

More than 0 in **difference** means that your checkout takes longer. **difference of lowest** compares the fastest open of each, which other work on the computer changes less.

- **A difference under about 100 ms can be chance.** `OPEN_REPEATS=12` makes more opens, to see a smaller one.
- **Merge `main` first,** or what it gained since counts too.
- **Leave the computer alone** while it runs.

The household it opens is empty, so drawing a full page isn't measured.
