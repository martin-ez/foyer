import { useSyncExternalStore } from "react";
import { whenStill } from "../design/stillness";

/** A value that views follow without rendering what's around them. */
export class Store<Value> {
  #value: Value;
  #followers = new Set<() => void>();

  constructor(value: Value) {
    this.#value = value;
  }

  get = (): Value => this.#value;

  set = (value: Value) => {
    if (Object.is(value, this.#value)) return;
    this.#value = value;
    for (const follower of [...this.#followers]) follower();
  };

  /** Calls `changed` after each change, until what it gives is called. */
  follow = (changed: () => void): (() => void) => {
    this.#followers.add(changed);
    return () => this.#followers.delete(changed);
  };

  /** Calls `changed` once nothing has moved for a moment after a change, however many came before
   *  that, until what it gives is called. While what follows is `inSight`, it's called after each
   *  change, and as soon as it comes into sight, for those before. */
  followOnceStill = (changed: () => void, inSight?: Store<boolean>): (() => void) => {
    let drop: (() => void) | null = null;
    const tell = () => {
      drop?.();
      drop = null;
      changed();
    };
    const stops = [
      this.follow(() => {
        if (inSight?.get()) return tell();
        drop?.();
        drop = whenStill(tell);
      }),
      inSight?.follow(() => {
        if (drop && inSight.get()) tell();
      }),
    ];
    return () => {
      for (const stop of stops) stop?.();
      drop?.();
    };
  };
}

/** What `store` holds, following it as it changes. */
export function useStore<Value>(store: Store<Value>): Value {
  return useSyncExternalStore(store.follow, store.get);
}
