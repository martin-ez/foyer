import { useEffect, useState } from "react";
import { holdMoving } from "./stillness";

/** Holds the page as moving while a finger or the mouse is on something. */
export class FingerOn {
  #isStill: (() => void) | null = null;

  landed = () => {
    this.#isStill ??= holdMoving();
  };

  lifted = () => {
    this.#isStill?.();
    this.#isStill = null;
  };
}

/** Holds the page as moving from when a finger has `landed` on what uses it until it's `lifted`, or
 *  what it's on goes away. */
export function useFingerOn(): FingerOn {
  const [finger] = useState(() => new FingerOn());
  useEffect(() => finger.lifted, [finger]);
  return finger;
}
