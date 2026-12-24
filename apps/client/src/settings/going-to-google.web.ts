/** What happens once someone is back from Google: `failed` with the backend's name for why it didn't
 *  let Foyer in, or `back` when there's nothing to say. */
export type BackFromGoogle = { failed: (error: string) => void; back: () => void };

/** Opens the page where someone lets Foyer in, in place of the app. */
export function goToGoogle(address: string, _: BackFromGoogle): void {
  window.location.assign(address);
}

/** Tells how letting Foyer in just ended, now that the app opens again, and once the browser shows
 *  the app as it was before. */
export function followGoogle({ failed, back }: BackFromGoogle): void {
  const error = new URLSearchParams(window.location.search).get("google-calendar-error");
  if (error !== null) failed(error);
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) back();
  });
}
