import { isNewAppAddress, newAppAddress } from "@foyer/shared/documents";

/** The address the new app opens at when it's open at `pathname`: its own, or Foyer's usual one once
 *  the household has switched to it. */
export function homeAt(pathname: string): string {
  return isNewAppAddress(pathname) ? newAppAddress : "/";
}

/** The address of the page `id` when the new app is open at `pathname`. */
export function addressOf(id: string, pathname: string): string {
  return `${isNewAppAddress(pathname) ? newAppAddress : ""}/${encodeURIComponent(id)}`;
}

/** The page an address names, or null when it only names the app. */
export function pageAt(pathname: string): string | null {
  const start = isNewAppAddress(pathname) ? newAppAddress.length : 0;
  const [name] = pathname.slice(start).split("/").filter(Boolean);
  if (!name) return null;
  try {
    return decodeURIComponent(name);
  } catch {
    return null;
  }
}
