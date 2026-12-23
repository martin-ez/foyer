import type { App } from "./kept-usual-app";

/** Gives what asks the backend which app opens at Foyer's usual address and has the browser keep
 *  the answer. When that's no longer the app `open` there, it changes over, once. For the new app
 *  open at an address of its own, which stays, `open` is null. */
export function usualAppFollower({
  open,
  ask,
  keep,
  changeOver,
}: {
  open: App | null;
  ask: () => Promise<App | null>;
  /** Keeps the answer, and says whether the browser could. */
  keep: (app: App) => boolean;
  changeOver: () => void;
}): () => Promise<void> {
  let changing = false;
  return async () => {
    const usual = await ask();
    if (usual === null || changing || !keep(usual)) return;
    if (open === null || usual === open) return;
    changing = true;
    changeOver();
  };
}
