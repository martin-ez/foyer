/** Tells someone why signing in with Google returned without signing them in, from the backend's
 *  name for it. */
export function signInProblem(error: string): string {
  return error === "not-in-household"
    ? "That Google account isn’t part of this household. Try another one."
    : "Signing in didn’t work. Try again.";
}
