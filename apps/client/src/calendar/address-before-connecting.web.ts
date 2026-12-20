const addressKey = "foyer.address-before-connecting";

/** Remembers in the tab the address of the view it's leaving to connect Google Calendar. */
export function keepAddressBeforeConnecting() {
  try {
    window.sessionStorage.setItem(addressKey, window.location.pathname + window.location.search);
  } catch {}
}

/** The address of the view the tab left from to connect Google Calendar, if it just came back. */
export function addressBeforeConnecting(): string | null {
  try {
    const address = window.sessionStorage.getItem(addressKey);
    return address?.startsWith("/") && !address.startsWith("//") ? address : null;
  } catch {
    return null;
  }
}

/** Forgets the address the tab left from, once it has come back to it. */
export function forgetAddressBeforeConnecting() {
  try {
    window.sessionStorage.removeItem(addressKey);
  } catch {}
}
