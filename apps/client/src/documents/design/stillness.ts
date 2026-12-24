const stillAfterMilliseconds = 250;

let moving = 0;
const waiting = new Set<() => void>();
const stopped = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Holds the page as moving until what it gives is called, as a move does while it runs. */
export function holdMoving(): () => void {
  moving += 1;
  stopTimer();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    moving -= 1;
    if (moving === 0 && stopped.size > 0) queueMicrotask(runStopped);
    if (moving === 0 && waiting.size > 0) runSoon();
  };
}

/** Whether anything on the page is moving now. */
export function isMoving(): boolean {
  return moving > 0;
}

/** Runs `work` that the next frame doesn't need once nothing has moved for a moment. Gives a
 *  function that drops the work if it hasn't run. */
export function whenStill(work: () => void): () => void {
  const once = () => work();
  waiting.add(once);
  if (moving === 0) runSoon();
  return () => {
    waiting.delete(once);
  };
}

/** Runs `work` now if nothing is moving, or right after what moves has stopped. Gives a function
 *  that drops the work if it hasn't run. */
export function afterMoves(work: () => void): () => void {
  if (moving === 0) {
    work();
    return () => {};
  }
  const once = () => work();
  stopped.add(once);
  return () => {
    stopped.delete(once);
  };
}

function runStopped() {
  if (moving > 0) return;
  const works = [...stopped];
  stopped.clear();
  for (const work of works) work();
}

function runSoon() {
  stopTimer();
  timer = setTimeout(() => {
    timer = null;
    const [next] = waiting;
    if (!next) return;
    waiting.delete(next);
    next();
    if (waiting.size > 0 && moving === 0) timer = setTimeout(runSoon);
  }, stillAfterMilliseconds);
}

function stopTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}
