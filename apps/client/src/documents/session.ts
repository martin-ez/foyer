import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newAppAddress } from "@foyer/shared/documents";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { useCallback, useEffect, useRef, useState } from "react";
import { openSession, type Session, signOut } from "../session/session";
import { problemFromSignIn } from "../session/sign-in";
import { forgetSignIn, keptSignIn } from "./kept-sign-in";

const transport = createConnectTransport({ baseUrl: window.location.origin });
const sessions = createClient(SessionService, transport);

/** Who is signed in on this browser: the member it opened as last, at once, then whoever the
 *  backend says, asked when the app starts and at each `check`, with why signing in didn't work when
 *  it just returned without signing anyone in. */
export function useSession(): {
  session: Session;
  check: () => Promise<void>;
  signOut: () => Promise<void>;
} {
  const [session, setSession] = useState<Session>({ status: "checking" });
  const signingOut = useRef<Promise<void> | null>(null);
  const check = useCallback(async () => {
    if (signingOut.current) return signingOut.current;
    const problem = problemFromSignIn();
    await openSession(sessions, keptSignIn, (opened) => {
      setSession(opened.status === "signed-out" && problem ? { ...opened, problem } : opened);
    });
  }, []);
  useEffect(() => {
    check();
  }, [check]);
  const leave = useCallback(async () => {
    signingOut.current = signOut(sessions, forgetSignIn).then(setSession);
    await signingOut.current;
    signingOut.current = null;
  }, []);
  return { session, check, signOut: leave };
}

/** Leaves for Google, which returns to the new app once the person is signed in. */
export function signInWithGoogle(): void {
  window.location.assign(`/auth/google?${new URLSearchParams({ return: newAppAddress })}`);
}
