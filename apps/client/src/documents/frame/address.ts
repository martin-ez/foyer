import { newAppAddress } from "@foyer/shared/documents";

/** The address of the page `id`. */
export function addressOf(id: string): string {
  return `${newAppAddress}/${encodeURIComponent(id)}`;
}

/** The page an address names, or null when it only names the new app. */
export function pageAt(pathname: string): string | null {
  const [name] = pathname.slice(newAppAddress.length).split("/").filter(Boolean);
  if (!name) return null;
  try {
    return decodeURIComponent(name);
  } catch {
    return null;
  }
}
