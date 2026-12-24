/** The exit code of each kind of failure. */
export const exitCodes = {
  unexpected: 1,
  mistyped: 2,
  "not-connected": 3,
  refused: 4,
  "share-used-up": 5,
  unreachable: 6,
} as const;

/** A kind of failure, which a script can tell from the others. */
export type FailureKind = keyof typeof exitCodes;

/** Why a command didn't do what it was asked: what happened, in words for whoever ran it, and the
 *  command to run next. */
export class Failure extends Error {
  readonly kind: FailureKind;
  readonly next: string;

  constructor(kind: FailureKind, message: string, next: string) {
    super(message);
    this.kind = kind;
    this.next = next;
  }
}
