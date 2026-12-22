import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newAppAddress } from "@foyer/shared/documents";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { useCallback, useEffect, useState } from "react";
import { checkSession, type Session } from "../session/session";
import { problemFromSignIn } from "../session/sign-in";

const transport = createConnectTransport({ baseUrl: window.location.origin });
const sessions = createClient(SessionService, transport);

/** Who is signed in on this browser, asked of the backend when the app starts and at each
 *  `check`, with why signing in didn't work when it just returned without signing anyone in. */
export function useSession(): { session: Session; check: () => void } {
  const [session, setSession] = useState<Session>({ status: "checking" });
  const check = useCallback(async () => {
    setSession({ status: "checking" });
    const checked = await checkSession(sessions);
    const problem = problemFromSignIn();
    setSession(checked.status === "signed-out" && problem ? { ...checked, problem } : checked);
  }, []);
  useEffect(() => {
    check();
  }, [check]);
  return { session, check };
}

/** Leaves for Google, which returns to the new app once the person is signed in. */
export function signInWithGoogle(): void {
  window.location.assign(`/auth/google?${new URLSearchParams({ return: newAppAddress })}`);
}
