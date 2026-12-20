import {
  addressBeforeConnecting,
  forgetAddressBeforeConnecting,
} from "../calendar/address-before-connecting";
import { addressText, homeAddress } from "./home-address";

const views: Record<string, () => Promise<unknown>> = {
  calendar: () => import("../app/(household)/calendar"),
  inbox: () => import("../app/(household)/inbox"),
  budget: () => import("../app/(household)/budget"),
  spaces: () => import("../app/(household)/spaces/[spaceId]"),
};

/** Puts the address the web app's first page opens on in place of the first page's, before the
 *  router starts, so the router opens that view at once rather than redirecting to it. */
export function openHomeAddress() {
  const { location, history } = window;
  if (location.pathname !== "/") return;
  const params = Object.fromEntries(new URLSearchParams(location.search));
  const address = addressText(homeAddress(params, addressBeforeConnecting()));
  history.replaceState(history.state, "", `${address}${location.hash}`);
  forgetAddressBeforeConnecting();
}

/** Loads the files of the view the address opens on, and of the layouts around it, all at once,
 *  rather than each once the one before it has run. A file that doesn't load is left to the
 *  router, which loads it again as it would have. */
export async function loadFirstView() {
  const view = views[window.location.pathname.split("/")[1] ?? ""];
  await Promise.allSettled([
    import("../app/_layout"),
    import("../app/(household)/_layout"),
    view?.(),
  ]);
}
