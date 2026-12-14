/** How long the page stays still before work that waits for it runs, so that a move's last frames
 *  and the renders that follow its landing have passed. */
export const stillAfterMilliseconds = 250;

let moving = 0;
const waiting = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Holds the page as moving until what it gives is called, as a move does from its start to its
 *  landing, gaps between its parts included. */
export function holdMoving(): () => void {
  moving += 1;
  stopTimer();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    moving -= 1;
    if (moving === 0 && waiting.size > 0) runSoon();
  };
}

/** Runs `work` once the page is still: nothing has moved for `stillAfterMilliseconds`. Work that
 *  the next frame doesn't need, but that renders much, waits for it, such as writing the address.
 *  Gives a function that drops the work if it hasn't run. */
export function whenStill(work: () => void): () => void {
  const once = () => work();
  waiting.add(once);
  if (moving === 0) runSoon();
  return () => {
    waiting.delete(once);
  };
}

function runSoon() {
  stopTimer();
  timer = setTimeout(() => {
    timer = null;
    const ready = [...waiting];
    waiting.clear();
    for (const work of ready) work();
  }, stillAfterMilliseconds);
}

function stopTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}
