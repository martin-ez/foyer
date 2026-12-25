import type { Refusal } from "./command.ts";

/** That the computer has no connection that works. */
export const notConnected: Refusal = {
  when: "This computer isn't connected, or its connection was removed or unused for 90 days",
  whatToDo: "Connect it with foyer auth login.",
};

/** That the programs connected to Foyer can do no more today. */
export const shareUsedUp: Refusal = {
  when: "The programs connected to Foyer have used up their share of today",
  whatToDo: "Stop, and try again at the time it gives. Until then every try is refused.",
};
