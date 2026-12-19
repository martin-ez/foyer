/** The iPad app never leaves for Google, so it has no address to remember. */
export function keepAddressBeforeConnecting() {}

/** The iPad app never leaves for Google, so it has no address to come back to. */
export function addressBeforeConnecting(): string | null {
  return null;
}

/** The iPad app never leaves for Google, so it has no address to forget. */
export function forgetAddressBeforeConnecting() {}
