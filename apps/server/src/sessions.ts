import { newId } from "@foyer/shared";
import { hasLeftAllowlist, isOnAllowlist } from "./allowlist";
import { hashSecret, newSecret } from "./secrets";

/** What every member sees of a member. */
export type Member = { id: string; name: string };

const day = 24 * 60 * 60 * 1000;

/** How long a session lasts without being used. */
export const sessionLifetime = 90 * day;

/** How long the iPad app has to exchange its one-time code for a session. */
export const signInCodeLifetime = 60 * 1000;

/** A session that hasn't ended, and whether this use moved its last use forward. */
export type LiveSession = { sessionId: string; member: Member; renewed: boolean };

/** What a session's token gives: the session, null once it has ended, or `on-hold` while the
 *  allowlist is missing, malformed or empty, which lets nobody in but ends no session. */
export type FoundSession = LiveSession | "on-hold" | null;

type SignInCode = { memberId: string; expiresAt: number };

/** The sessions of a store's members, in its `sessions` table, and the iPad's one-time codes, which
 *  are only kept in memory. */
export class Sessions {
  readonly #sql: SqlStorage;
  readonly #householdId: string;
  readonly #people: string;
  readonly #codes = new Map<string, SignInCode>();

  /** `people` is the SQL for a table of each member's `id`, `name` and `email`, and `householdId`
   *  names the household whose allowlist lets them in. */
  constructor(sql: SqlStorage, householdId: string, people: string) {
    this.#sql = sql;
    this.#householdId = householdId;
    this.#people = people;
  }

  /** Starts a session for a member and returns its token, of which only a hash is stored. Removes
   *  the sessions that ended unused. */
  async start(memberId: string): Promise<string> {
    const token = newSecret();
    const tokenHash = await hashSecret(token);
    const now = Date.now();
    this.#sql.exec("DELETE FROM sessions WHERE last_used_at <= ?", now - sessionLifetime);
    this.#sql.exec(
      "INSERT INTO sessions (id, token_hash, member_id, created_at, last_used_at) VALUES (?, ?, ?, ?, ?)",
      newId(),
      tokenHash,
      memberId,
      now,
      now,
    );
    return token;
  }

  /** Gives a member a one-time code, valid for a minute, that the iPad app exchanges for a
   *  session. */
  issueCode(memberId: string): string {
    const code = newSecret();
    this.#codes.set(code, { memberId, expiresAt: Date.now() + signInCodeLifetime });
    return code;
  }

  /** The member a one-time code was given to, once. Null for a code that was never given, was used,
   *  or expired, and for a member whose email has left the allowlist. */
  takeCode(code: string): Member | null {
    const now = Date.now();
    const given = this.#codes.get(code);
    for (const [each, { expiresAt }] of this.#codes) {
      if (each === code || expiresAt <= now) this.#codes.delete(each);
    }
    if (!given || given.expiresAt <= now) return null;
    const [member] = this.#sql
      .exec<Member & { email: string }>(
        `SELECT id, name, email FROM ${this.#people} WHERE id = ?`,
        given.memberId,
      )
      .toArray();
    if (!member || !isOnAllowlist(member.email, this.#householdId)) return null;
    return { id: member.id, name: member.name };
  }

  /** The session a token belongs to. It ends after 90 days without use, or once its member's email
   *  leaves the allowlist, and is on hold while nobody is let in. Using it moves its last use forward
   *  at most once a day, and `renewed` says when this use did. */
  async withToken(token: string): Promise<FoundSession> {
    const [session] = this.#sql
      .exec<{ id: string; last_used_at: number; member_id: string; name: string; email: string }>(
        `SELECT sessions.id, sessions.last_used_at, people.id AS member_id, people.name, people.email
         FROM sessions JOIN ${this.#people} AS people ON people.id = sessions.member_id
         WHERE sessions.token_hash = ?`,
        await hashSecret(token),
      )
      .toArray();
    if (!session) return null;

    const now = Date.now();
    if (session.last_used_at <= now - sessionLifetime) {
      this.#sql.exec("DELETE FROM sessions WHERE id = ?", session.id);
      return null;
    }
    if (!isOnAllowlist(session.email, this.#householdId)) {
      if (!hasLeftAllowlist(session.email, this.#householdId)) return "on-hold";
      this.endAllOf(session.member_id);
      return null;
    }
    const renewed = session.last_used_at <= now - day;
    if (renewed) {
      this.#sql.exec("UPDATE sessions SET last_used_at = ? WHERE id = ?", now, session.id);
    }
    return {
      sessionId: session.id,
      member: { id: session.member_id, name: session.name },
      renewed,
    };
  }

  /** Ends the session a token belongs to, and gives its id, or null when it had ended already. */
  async end(token: string): Promise<string | null> {
    const tokenHash = await hashSecret(token);
    const [ended] = this.#sql
      .exec<{ id: string }>("DELETE FROM sessions WHERE token_hash = ? RETURNING id", tokenHash)
      .toArray();
    return ended?.id ?? null;
  }

  /** Ends every session of a member. */
  endAllOf(memberId: string): void {
    this.#sql.exec("DELETE FROM sessions WHERE member_id = ?", memberId);
  }
}
