# Motion checks

Playwright measurements of how smoothly the web app moves, one `*.motion.ts` file for each part of the app, run by `pnpm --filter @foyer/client check-motion`. It exports the web app as deploys do, since the development build is several times slower, and measures it in a phone's viewport with the page's main thread slowed 4×, about a phone's speed, and in an iPad's at this computer's. [Development](../../../docs/development.md#checking-the-app) explains its backend.

CI doesn't run them, and their numbers depend on the computer: compare a change against `main` on the same computer, one run after the other, with nothing else busy.

## What it measures

Each move is made once to warm up, then five times while Chrome traces it. A move lasts from the touch that starts it until nothing on the page has changed for 400 ms. The table at the end gives the median of the five:

- **response:** from the touch to the first frame shown after it.
- **duration:** from the touch to the last change on the page.
- **dropped %:** the frames Chrome dropped while it moved, of all the frames it had to draw.
- **worst gap:** the longest time between two frames shown while it moved, so the worst stutter. A screen shows a frame every 17 ms at 60 Hz: a gap of 50 ms is a visible jump. "Worst gap of all" is the worst of the five.
- **longest task:** the longest the page's main thread was busy without a break. Moves driven from JavaScript can't draw a frame meanwhile.
- **script, style and layout, paint:** the main thread's time on each while it moved.

Each move's trace is kept in `results/<viewport>/<move>.json`: load it in Chrome's DevTools, in the Performance panel, to see what ran. `MOTION_PROFILE=1` adds JavaScript's call stacks to the traces, which slows the page a little, and `MOTION_REPEATS=10` makes each move ten times. Arguments go to `playwright test`, such as a file name or `--grep "lays the week"`.

## On a phone

To measure on an Android phone's Chrome instead, connected with USB debugging on, unlocked, with Chrome open:

```sh
adb reverse tcp:8790 tcp:8790
adb forward tcp:9222 localabstract:chrome_devtools_remote
PHONE_OVER_USB=1 pnpm --filter @foyer/client check-motion
```

It opens a tab of its own in the phone's Chrome, at its own speed, and closes it when it's done. Keep the screen on and Chrome in front meanwhile: a hidden tab draws no frames.

## Writing a move

`measure(name, { prepare, act })` from `motion.ts` measures one. `prepare` sets the move up, untimed, such as opening the view it starts from, and `act` makes it with the touch or the finger's moves that start it and nothing else, so the move's time is the app's alone. `tap` and `slide` touch as a finger does.

Every move in a viewport works on the same household, filled once at the start with the spaces and tasks in `spaces`, so a move that changes it, such as ticking a task, uses its own tasks.
