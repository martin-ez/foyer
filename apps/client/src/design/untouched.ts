import { wholePage } from "../frame/whole-page";
import { whenStill } from "./stillness";

const pressing = new Set<number>();
const waiting = new Set<() => void>();
let isFollowing = false;

/** Runs `work` that would get in the way of a finger once nothing has moved for a moment and
 *  nothing is pressed on the page. The iPad, where such work holds nothing up, only waits for what
 *  moves. Gives a function that drops the work if it hasn't run. */
export function whenUntouched(work: () => void): () => void {
  followPresses();
  let drop = () => {};
  const wait = () => {
    drop = whenStill(() => {
      if (pressing.size > 0) waiting.add(wait);
      else work();
    });
  };
  wait();
  return () => {
    drop();
    waiting.delete(wait);
  };
}

function followPresses(): void {
  if (isFollowing) return;
  isFollowing = true;
  const page = wholePage();
  page?.addEventListener("pointerdown", pressed, true);
  page?.addEventListener("pointerup", lifted, true);
  page?.addEventListener("pointercancel", lifted, true);
}

function pressed({ pointerId, isPrimary }: PointerEvent): void {
  if (isPrimary) pressing.clear();
  pressing.add(pointerId);
}

function lifted({ pointerId }: PointerEvent): void {
  pressing.delete(pointerId);
  if (pressing.size > 0) return;
  const waits = [...waiting];
  waiting.clear();
  for (const wait of waits) wait();
}
