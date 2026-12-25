const connectPath = "/connect";
const codeParameter = "code";

/** The code in the address that connects an app, or "" when it has none, for someone to type. Null at
 *  any other address. */
export function askedToConnect(): string | null {
  const { pathname, search } = window.location;
  return pathname === connectPath ? (new URLSearchParams(search).get(codeParameter) ?? "") : null;
}

/** The address that connects the app which shows `code`. */
export function connectAddress(code: string): string {
  return code === ""
    ? connectPath
    : `${connectPath}?${new URLSearchParams({ [codeParameter]: code })}`;
}

/** Leaves the address that connects an app for `address`, in its place in the browser's history. */
export function leaveConnecting(address: string): void {
  window.history.replaceState(null, "", address);
}
