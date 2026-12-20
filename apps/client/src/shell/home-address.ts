/** An address in the app: its path, and what its query says. */
export type Address = {
  pathname: string;
  params: Record<string, string | string[] | undefined>;
};

/** Where the app's first page opens: on the Calendar, or on `before`, the address of the view the
 *  web app left from to connect Google Calendar, when it comes back from Google, keeping what both
 *  addresses say, such as the Calendar's week or why connecting didn't work. */
export function homeAddress(params: Address["params"], before: string | null): Address {
  const [pathname = "/calendar", query] = before?.split("?") ?? [];
  const kept = Object.fromEntries(new URLSearchParams(query));
  return { pathname, params: { ...kept, ...params } };
}

/** `address` as the browser writes it, such as `/calendar?span=week`. */
export function addressText({ pathname, params }: Address): string {
  const query = new URLSearchParams();
  for (const [name, values] of Object.entries(params)) {
    for (const value of [values ?? []].flat()) query.append(name, value);
  }
  const text = query.toString();
  return text ? `${pathname}?${text}` : pathname;
}
