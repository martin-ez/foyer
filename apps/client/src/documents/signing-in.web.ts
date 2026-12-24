import type { Session } from "../session/session";

const errorParameter = "sign-in-error";

/** Leaves for Google, which returns to `address` once the person is signed in. The page is
 *  replaced, so this never resolves. */
export function signInHere(address: string): Promise<Session> {
  window.location.assign(`/auth/google?${new URLSearchParams({ return: address })}`);
  return new Promise(() => {});
}

/** The web app signs in without Google at the local backend's own address. */
export const signInWithoutGoogle: (() => Promise<Session>) | undefined = undefined;

/** The backend's name for why signing in just failed, if it did, which it gives once: reading it
 *  takes it out of the address. */
export function whySignInFailed(): string | undefined {
  const address = new URL(window.location.href);
  const error = address.searchParams.get(errorParameter);
  if (!error) return undefined;
  address.searchParams.delete(errorParameter);
  window.history.replaceState(window.history.state, "", address);
  return error;
}

/** Ends the session on the backend, which has the browser forget it too. */
export async function endingSession(end: () => Promise<unknown>): Promise<void> {
  await end();
}
