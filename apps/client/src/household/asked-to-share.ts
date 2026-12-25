/** Null: a space's address asks to share it in the web app, which the iPad's app never opens. */
export function askedToShare(): string | null {
  return null;
}

/** The address that asks whether to share a space, only ever used in the web app. */
export function sharingAddress(_spaceId: string): string {
  return "/";
}
