/** The address of the page `id`. */
export function addressOf(id: string): string {
  return `/${encodeURIComponent(id)}`;
}

/** The page an address names, or null when it only names the app. */
export function pageAt(pathname: string): string | null {
  const [name] = pathname.split("/").filter(Boolean);
  if (!name) return null;
  try {
    return decodeURIComponent(name);
  } catch {
    return null;
  }
}

/** Where `at` leads: an address of the paper app, which Foyer was before, or one from while this app
 *  was at `/new`, leads to the same page here. Any other stays as it is. */
export function addressNow(at: URL): string {
  const { pathname, search, searchParams } = at;
  const [, place, ...inPlace] = pathname.split("/");
  const page = pageAt(inPlace.join("/"));
  if (place === "new") return (page ? addressOf(page) : "/") + search;
  const opened = searchParams.getAll("open").at(-1) || (place === "spaces" && page);
  return opened ? addressOf(opened) : pathname + search;
}
