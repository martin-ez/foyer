# Motion checks

Playwright measurements of how smoothly the web app moves, one `*.motion.ts` file for each part of the app, run by `pnpm --filter @foyer/client check-motion`. It exports the web app as deploys do, since the development build is several times slower, and measures it in a phone's viewport with the page's main thread slowed 4×, about a phone's speed, and in an iPad's at this computer's. [Development](../../../docs/development.md#checking-the-app) explains its backend.

CI doesn't run them, and their numbers depend on the computer: compare a change against `main` on the same computer, one run after the other, with nothing else busy.

## What it measures

Each move is made once to warm up, then five times while Chrome traces it. A move lasts from the touch that starts it, once it reaches the page, until nothing on the page has changed for 400 ms. The table at the end gives the median of the five:

- **response:** from the touch to the first frame shown after it, so how long a tap shows nothing. When the move starts with a hold, such as a drag of a row, it counts from the end of the hold, once the app takes hold of what's under the finger.
- **response budget:** the response the move may have, marked OVER when it took longer. Today's app's moves have none.
- **duration:** from the touch to the last change on the page.
- **dropped %:** the frames Chrome dropped while it moved, of all the frames it had to draw.
- **worst gap:** the longest wait for a frame after the first, so the worst stutter. A screen shows a frame every 17 ms at 60 Hz: a gap of 50 ms is a visible jump. "Worst gap of all" is the worst of the five.
  - It leaves out pauses with nothing to draw, such as a finger resting. After one, the wait starts when the page next has something to draw.
  - It counts a task of 50 ms or more that the next frame had to wait for, even right after a pause. The checks' finger waits for the page before it moves again, so Chrome sees nothing to draw during the task and calls the page idle. A real finger keeps moving.
- **gap budget:** the worst gap the move may have, marked OVER when it had more.
- **longest task:** the longest the page's main thread was busy without a break. Moves driven from JavaScript can't draw a frame meanwhile.
- **script, style and layout, paint:** the main thread's time on each while it moved.

The browser's window is made taller than the page it holds. At the page's own height, the window leaves the strip along the page's foot undrawn, and anything that moves only there counts as dropped frames.

Each move's trace is kept in `results/<viewport>/<move>.json`: load it in Chrome's DevTools, in the Performance panel, to see what ran. `MOTION_PROFILE=1` adds JavaScript's call stacks to the traces, which slows the page a little, and `MOTION_REPEATS=10` makes each move ten times. Arguments go to `playwright test`, such as a file name or `--grep "lays the week"`.

## Budgets

A move that passes either of its budgets fails, both in `measure.ts`:

- **Its worst gap:** `gapBudget`, 50 ms, past which a person sees the page jump.
- **Its response:** `responseBudget`, 200 ms, past which a tap no longer feels answered, by the web's own measure, Interaction to Next Paint. It's for the new app's moves only.

A move that stutters more or answers later today has a budget of its own for the viewport where it does, in its `budget` or its `responseBudget`: a debt to pay off. A move's worst gap moves by up to a fifth from one run to the next, and further when its stutter is one long task that lands inside the move or just after it, so set a budget a fifth above the most it has measured in two runs. Lower it when a change makes the move better, and take it away once the move keeps to 50 ms, or to 200 ms for its response. Never raise a budget to let a change through: find what the change made slower.

The gap budgets hold where the browser draws on the computer's GPU, as phones and iPads do, which the report names first. Without a GPU, as in a cloud session, Chromium draws WebGL in software, where copying a page's Skia canvas to the screen takes tens of milliseconds, about twenty times a GPU's: there, compare a change against `main` instead.

The response budgets hold without a GPU too, since a slow move's wait is all work on the page's main thread. They depend on how fast the computer is instead, and cloud sessions' computers differ: when a move passes its response budget, measure `main` on the same computer before looking for what the change made slower.

To find what makes a move slow, `MOTION_PROFILE=1` traces where the main thread's time goes. Most stutters come from rendering more than the move needs, such as every view rendering because one told the frame around them something, or from a move run in JavaScript rather than by `Motion`, as `apps/client/AGENTS.md` explains.

## On a phone

To measure on an Android phone's Chrome instead, connected with USB debugging on, unlocked, with Chrome open:

```sh
adb reverse tcp:8790 tcp:8790
adb forward tcp:9222 localabstract:chrome_devtools_remote
PHONE_OVER_USB=1 pnpm --filter @foyer/client check-motion
```

It opens a tab of its own in the phone's Chrome, at its own speed, and closes it when it's done. Keep the screen on and Chrome in front meanwhile: a hidden tab draws no frames.

## Writing a move

`measure(name, { prepare, act, arrived })`, from the `test` in `measure.ts`, measures one. `prepare` sets the move up, untimed, such as opening the view it starts from, and `act` makes it with the touch or the finger's moves that start it and nothing else, so the move's time is the app's alone. `arrived` expects where the move ends, so a move that went nowhere fails rather than measuring nothing. When the move starts with a hold, `hold` is how long the app waits before it takes hold: import it from the app, such as `holdTakes`, rather than the longer time the check's finger rests. `tap` and `slide` from `motion.ts` touch as a finger does.

Every move in a viewport works on the same household, filled once at the start with the spaces and tasks in `spaces`, so a move that changes it, such as ticking a task, uses its own tasks.

## The new app's moves

The new app's moves are in `documents/`, measured in the same viewports with the same gap budget and a budget for their response too, and open it at its own address. They use `measure.ts` and never `motion.ts`, which knows today's app: move what both need into `measure.ts`. Run only them with `check-motion motion-checks/documents`.
