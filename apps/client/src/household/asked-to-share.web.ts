import { sharingParameter, sharingPath } from "@foyer/shared";
import { pageAt } from "../frame/address";

/** The space whose address also asks whether to share it, or null at any other address. */
export function askedToShare(): string | null {
  const { pathname, search } = window.location;
  return new URLSearchParams(search).has(sharingParameter) ? pageAt(pathname) : null;
}

/** The address that asks whether to share a space. */
export function sharingAddress(spaceId: string): string {
  return sharingPath(encodeURIComponent(spaceId));
}
