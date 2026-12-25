import { openAuthSessionAsync } from "expo-web-browser";

/** What happens once someone is back from Google: `failed` with the backend's name for why it didn't
 *  let Foyer in, or `back` when there's nothing to say. */
export type BackFromGoogle = { failed: (error: string) => void; back: () => void };

const returnsTo = "foyer://google-calendar";

/** Opens the page where someone lets Foyer in, in a sheet over the app, and tells how that ended. */
export async function goToGoogle(address: string, { failed, back }: BackFromGoogle): Promise<void> {
  const returned = await openAuthSessionAsync(address, returnsTo).catch(() => null);
  back();
  if (returned === null) return failed("failed");
  if (returned.type !== "success") return;
  const error = new URL(returned.url).searchParams.get("error");
  if (error !== null) failed(error);
}

/** The iPad's app never closes to let Foyer in, so there's nothing to tell as it opens. */
export function followGoogle(_: BackFromGoogle): void {}
