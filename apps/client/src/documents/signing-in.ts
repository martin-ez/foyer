import { createClient } from "@connectrpc/connect";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { openAuthSessionAsync } from "expo-web-browser";
import { finishSignIn, type Session } from "../session/session";
import { forgetSessionToken, keepSessionToken, readSessionToken } from "../session/session-token";
import { backendTransport, backendUrl } from "./backend";
import { signInProblem } from "./sign-in-problem";

const returnsTo = "foyer://signed-in";
const localEmail = "you@example.com";

/** Signs in with Google in the system's own sheet, over the app. */
export function signInHere(_: string): Promise<Session> {
  return signInAt("/auth/google?app=ipad");
}

/** Signs in at the local backend without Google. Only development builds can. */
export const signInWithoutGoogle: (() => Promise<Session>) | undefined = __DEV__
  ? () => signInAt(`/auth/dev?email=${encodeURIComponent(localEmail)}&app=ipad`, inPrivate)
  : undefined;

/** The iPad hears why signing in failed as it ends, never as the app opens. */
export function whySignInFailed(): string | undefined {
  return undefined;
}

/** Ends the session on the backend, then forgets its token, unless there's another one by then. */
export async function endingSession(end: () => Promise<unknown>): Promise<void> {
  const ended = await readSessionToken();
  await end();
  if ((await readSessionToken()) === ended) await forgetSessionToken();
}

const inPrivate = { preferEphemeralSession: true };

async function signInAt(address: string, options?: typeof inPrivate): Promise<Session> {
  const returned = await openAuthSessionAsync(`${backendUrl()}${address}`, returnsTo, options);
  if (returned.type !== "success") return { status: "signed-out" };
  const sessions = createClient(SessionService, backendTransport());
  const session = await finishSignIn(returned.url, sessions, keepSessionToken);
  if (session.status !== "signed-out" || !session.problem) return session;
  const error = new URL(returned.url).searchParams.get("error") ?? "failed";
  return { status: "signed-out", problem: signInProblem(error) };
}
