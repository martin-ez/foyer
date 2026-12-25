import { Code, ConnectError, type HandlerContext } from "@connectrpc/connect";
import type { Acted } from "../connections";
import type { Documents } from "../documents";
import { householdOfCall, unavailable } from "../signed-in";

/** Has the household do what a program asks with the key its call carries. Fails as unauthenticated
 *  without a key that works, as unavailable while the key is on hold, and as resource exhausted once
 *  a daily limit is reached, saying when it starts again in words and in a `Retry-After` header. */
export async function actWithKey<Answer>(
  context: HandlerContext,
  ask: (store: DurableObjectStub<Documents>, key: string) => Promise<Acted<Answer>>,
): Promise<Answer> {
  const key = keyIn(context.requestHeader);
  if (!key) throw new ConnectError("This call carries no key.", Code.Unauthenticated);
  const acted = await ask(householdOfCall(context), key);
  switch (acted.is) {
    case "done":
      return acted.answer;
    case "unauthenticated":
      throw new ConnectError(
        "This key doesn't work. It was removed, wasn't used for 90 days, or its member left the household.",
        Code.Unauthenticated,
      );
    case "on-hold":
      throw unavailable();
    case "limited":
      throw new ConnectError(
        `${limitReached[acted.whose]} It starts again at ${timeIn(acted.timeZone, acted.until)}.`,
        Code.ResourceExhausted,
        { "Retry-After": String(Math.max(1, Math.ceil((acted.until - Date.now()) / 1000))) },
      );
  }
}

const limitReached = {
  connections: "The programs connected to Foyer have used up their share of today.",
  household: "Foyer has used up what it can do today for free.",
};

function keyIn(headers: Headers): string | null {
  return headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}

function timeIn(timeZone: string, at: number): string {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone || "UTC",
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
  return timeZone ? time : `${time} UTC`;
}
