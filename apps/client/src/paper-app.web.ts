import { whenStill } from "./design/stillness";

/** Deletes what the paper app, which Foyer was before, kept in this browser: a database with who
 *  was signed in and what they did that was never sent. */
export function forgetPaperApp(): void {
  whenStill(() => {
    try {
      indexedDB.deleteDatabase("foyer");
    } catch {}
  });
}
