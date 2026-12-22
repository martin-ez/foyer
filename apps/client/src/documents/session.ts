import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newAppAddress } from "@foyer/shared/documents";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { useCallback, useEffect, useRef, useState } from "react";
import { openSession, type Session } from "../session/session";
import { errorFromSignIn } from "../session/sign-in";
import { forgetSignIn, keptLeaving, keptSignIn } from "./kept-sign-in";
import { Leaving } from "./leaving";
import { signInProblem } from "./sign-in-problem";

const transport = createConnectTransport({ baseUrl: window.location.origin });
const sessions = createClient(SessionService, transport);
const leaving = new Leaving(sessions, keptLeaving);
const longestWait = 2000;

/** Who is signed in on this browser: the member it opened as last, at once, then whoever the
 *  backend says, asked when the app starts and at each `check`, with why signing in didn't work when
 *  it just returned without signing anyone in. `signOut` is done once this browser has forgotten
 *  them, and the backend hears of it as soon as it can. */
export function useSession(): {
  session: Session;
  check: () => Promise<void>;
  signOut: () => Promise<void>;
} {
  const [session, setSession] = useState<Session>({ status: "checking" });
  const signingOut = useRef(false);
  const check = useCallback(async () => {
    if (signingOut.current) return;
    if (leaving.isUnfinished) {
      setSession({ status: "signed-out" });
      await leaving.finish();
      return;
    }
    const error = errorFromSignIn();
    await openSession(sessions, keptSignIn, (opened) => {
      if (signingOut.current || leaving.isUnfinished) return;
      const problem = opened.status === "signed-out" && error && signInProblem(error);
      setSession(problem ? { status: "signed-out", problem } : opened);
    });
  }, []);
  useEffect(() => {
    check();
    const finish = () => leaving.finish();
    window.addEventListener("online", finish);
    return () => window.removeEventListener("online", finish);
  }, [check]);
  const signOut = useCallback(async () => {
    signingOut.current = true;
    leaving.start();
    await forgetSignIn();
    setSession({ status: "signed-out" });
    signingOut.current = false;
    leaving.finish();
  }, []);
  return { session, check, signOut };
}

/** Leaves for Google, which returns to `address` in the new app once the person is signed in. */
export async function signInWithGoogle(address = newAppAddress): Promise<void> {
  const waited = new Promise((resolve) => setTimeout(resolve, longestWait));
  await Promise.race([leaving.finish(), waited]);
  leaving.drop();
  window.location.assign(`/auth/google?${new URLSearchParams({ return: address })}`);
}
