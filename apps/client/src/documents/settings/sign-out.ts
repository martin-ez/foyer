import { losingWords } from "../frame/connection";
import { ask } from "../frame/questions";

/** Signs out at once, or asks first when `waiting` changes haven't been sent and would be lost. */
export function askToSignOut(waiting: number, signOut: () => void) {
  if (waiting === 0) return signOut();
  ask({
    title: "Sign out?",
    words: losingWords(waiting),
    stay: "Stay signed in",
    go: { title: "Sign out anyway", onPress: signOut },
  });
}
