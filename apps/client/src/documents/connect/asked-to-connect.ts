/** Null: apps connect at an address of the web app, which the iPad's app never opens. */
export function askedToConnect(): string | null {
  return null;
}

/** The address that connects the app which shows `code`, only ever used in the web app. */
export function connectAddress(_code: string): string {
  return "/";
}

/** Leaves the address that connects an app, which the iPad's app is never at. */
export function leaveConnecting(_address: string): void {}
