import { createClient } from "@connectrpc/connect";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { useCallback, useEffect, useRef, useState } from "react";
import { backendTransport } from "./backend";
import { followNetwork } from "./frame/network";
import { followSight } from "./frame/sight";
import { forgetSignIn, keptLeaving, keptSignIn } from "./kept-sign-in";
import { Leaving } from "./leaving";
import { openSession, type Session } from "./session/session";
import { signInProblem } from "./sign-in-problem";
import { endingSession, whySignInFailed } from "./signing-in";

const sessions = createClient(SessionService, backendTransport());
const leaving = new Leaving(
  { signOut: () => endingSession(() => sessions.signOut({})) },
  keptLeaving,
);
const longestWait = 2000;

/** Who is signed in on this device: the member it opened as last, at once, then whoever the backend
 *  says at each `check`, with why signing in just failed. `signOut` is done once the device has
 *  forgotten them, and the backend hears of it as soon as it can. */
export function useSession(): {
  session: Session;
  check: () => Promise<void>;
  /** Signs in as `way` does. */
  signIn: (way: () => Promise<Session>) => Promise<void>;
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
    const error = whySignInFailed();
    await openSession(sessions, keptSignIn, (opened) => {
      if (signingOut.current || leaving.isUnfinished) return;
      const problem = opened.status === "signed-out" && error && signInProblem(error);
      setSession(problem ? { status: "signed-out", problem } : opened);
    });
  }, []);
  useEffect(() => {
    check();
    const finish = () => leaving.finish();
    const leaveSight = followSight(finish);
    const leaveNetwork = followNetwork((isOnline) => {
      if (isOnline) finish();
    });
    return () => {
      leaveNetwork();
      leaveSight();
    };
  }, [check]);
  const signIn = useCallback(async (way: () => Promise<Session>) => {
    const waited = new Promise((resolve) => setTimeout(resolve, longestWait));
    await Promise.race([leaving.finish(), waited]);
    leaving.drop();
    const opened = await way();
    if (opened.status === "signed-in") await keptSignIn.signedIn(opened.member);
    setSession(opened);
  }, []);
  const signOut = useCallback(async () => {
    signingOut.current = true;
    leaving.start();
    await forgetSignIn();
    setSession({ status: "signed-out" });
    signingOut.current = false;
    leaving.finish();
  }, []);
  return { session, check, signIn, signOut };
}
