/** One of the two apps the household can use while it moves from today's to the new one. */
export type App = "todays" | "new";

const key = "foyer-usual-app";

/** Which app this browser opens at Foyer's usual address. */
export const keptUsualApp = {
  /** The app, or null when this browser hasn't been told yet. */
  read(): App | null {
    try {
      const kept = localStorage.getItem(key);
      return kept === "todays" || kept === "new" ? kept : null;
    } catch {
      return null;
    }
  },

  /** Keeps `app` for the next time, and says whether the browser could. */
  write(app: App): boolean {
    try {
      localStorage.setItem(key, app);
      return true;
    } catch {
      return false;
    }
  },
};
