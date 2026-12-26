# Motion checks

Playwright measurements of how smoothly the web app moves, one `*.motion.ts` file for each part of the app:

```bash
pnpm --filter @foyer/client check-motion
```

It measures the web app as deploys export it, since a development build is several times slower: in a phone's viewport at about a phone's speed, and in an iPad's at this computer's. The numbers depend on the computer, so compare a change with `main` on the same one, one run after the other, with nothing else busy.

## Reading the numbers

Each move is made once to warm up, then five times, from the touch that starts it until nothing has changed for 400 ms. The table gives the median, and the ones that matter most are:

- **response:** how long a tap shows nothing. For a drag, it counts from when the app takes hold.
- **worst gap:** the longest wait for a frame, so the worst stutter. A pause with nothing to draw doesn't count.
- **longest task:** how long the page's main thread was busy without a break.

A move fails when it passes a budget, both in `measure.ts`: 50 ms for its worst gap, past which people see a jump, and 200 ms for its response, past which a tap feels unanswered.

- **A move with a budget of its own is a debt.** Lower it as the move gets better, and never raise it to let a change through. For a new one, take a fifth above the most it measured in two runs.
- **Without a GPU,** as in a cloud session, gaps come out far longer, so compare them with `main` instead. Responses still hold, though they depend on how fast the computer is.

To find what makes a move slow, open its trace, `results/<viewport>/<move>.json`, in the Performance panel of Chrome's DevTools. `MOTION_PROFILE=1` adds JavaScript's call stacks. Most stutters come from rendering more than the move needs, or from a move that doesn't run through `Motion`, as [the app's rules](../AGENTS.md#moving-smoothly) say.

`MOTION_REPEATS=10` makes each move ten times, and arguments go to `playwright test`, such as `--grep "ticks an item"`.

## On an Android phone

Connect it with USB debugging on, unlocked, with Chrome open in front:

```bash
adb reverse tcp:8790 tcp:8790
adb forward tcp:9222 localabstract:chrome_devtools_remote
PHONE_OVER_USB=1 pnpm --filter @foyer/client check-motion
```

## Adding a move

`measure(name, { prepare, act, arrived })`, from the `test` in `measure.ts`, measures one. `prepare` sets it up, untimed, and puts back what the move changes. `act` makes it, with the touches that start it and nothing else. `arrived` expects where it ends, so a move that went nowhere fails.

When it starts with a hold, `hold` is how long the app waits before it takes hold, imported from the app, such as `holdTakes` from `frame/finger.ts`. The [web checks'](../web-checks/README.md#writing-one) helpers work here too.
