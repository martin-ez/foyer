import type { Session } from "../session/session";
import { errorFromSignIn } from "../session/sign-in";

/** Leaves for Google, which returns to `address` once the person is signed in. The page is
 *  replaced, so this never resolves. */
export function signInHere(address: string): Promise<Session> {
  window.location.assign(`/auth/google?${new URLSearchParams({ return: address })}`);
  return new Promise(() => {});
}

/** The web app signs in without Google at the local backend's own address. */
export const signInWithoutGoogle: (() => Promise<Session>) | undefined = undefined;

/** The backend's name for why signing in just failed, if it did, which it gives once. */
export function whySignInFailed(): string | undefined {
  return errorFromSignIn();
}

/** Ends the session on the backend, which has the browser forget it too. */
export async function endingSession(end: () => Promise<unknown>): Promise<void> {
  await end();
}
