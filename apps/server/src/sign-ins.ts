import { newId } from "@foyer/shared";
import { first, insert } from "./act";
import { hasLeftAllowlist, isOnAllowlist, removeFromAllowlistLocally } from "./allowlist";
import { CaptureKeys } from "./capture-keys";
import { Connections } from "./connections";
import { type Member, Sessions } from "./sessions";

/** A Google account that signed in: Google's id for it, its email and its owner's first name. */
export type Account = { subject: string; email: string; name: string };

/** What signing in gives: the member let in, null for someone who isn't on the allowlist, or
 *  `on-hold` while the allowlist is missing, malformed or empty. */
export type Joined = Member | "on-hold" | null;

const switchedKey = "switched";

const people = `(SELECT members.id, members.name, sign_ins.email
  FROM members JOIN sign_ins ON sign_ins.member_id = members.id)`;

/** Who can sign in to the household, with their sessions, capture keys and connections. None of it is
 *  ever sent to a device. */
export class SignIns {
  readonly sessions: Sessions;
  readonly captureKeys: CaptureKeys;
  readonly connections: Connections;
  readonly #storage: DurableObjectStorage;
  readonly #householdId: string;

  /** `householdId` names the household whose allowlist lets people in. */
  constructor(storage: DurableObjectStorage, householdId: string) {
    this.#storage = storage;
    this.#householdId = householdId;
    this.sessions = new Sessions(storage.sql, householdId, people);
    this.captureKeys = new CaptureKeys(storage, householdId, people);
    this.connections = new Connections(storage, householdId, people);
  }

  /** Since when a household that began in the paper app's store has had its sign-ins here, or null
   *  for one that began here. */
  get hereSince(): number | null {
    return this.#storage.kv.get<{ at: number }>(switchedKey)?.at ?? null;
  }

  /** Lets a Google account in when its email is on the allowlist, as the member who signed in with
   *  it before, or as a new one, whom `add` adds to the household. */
  join({ subject, email, name }: Account, add: (member: Member) => void): Joined {
    if (!isOnAllowlist(email, this.#householdId)) {
      return hasLeftAllowlist(email, this.#householdId) ? null : "on-hold";
    }
    const { sql } = this.#storage;
    const known = first<Member>(
      sql,
      `SELECT members.id, members.name FROM members JOIN sign_ins ON sign_ins.member_id = members.id
       WHERE google_subject = ?`,
      subject,
    );
    if (known) {
      sql.exec("UPDATE sign_ins SET email = ? WHERE member_id = ?", email, known.id);
      return known;
    }
    const member = { id: newId(), name };
    this.#storage.transactionSync(() => {
      insert(sql, "sign_ins", { member_id: member.id, email, google_subject: subject });
      add(member);
    });
    return member;
  }

  /** Lets an email on the allowlist in without Google, for local development, as the member who
   *  signed in with it before, or as a new one named after it. */
  joinWithoutGoogle(email: string, add: (member: Member) => void): Joined {
    const address = email.trim().toLowerCase();
    const known = first<{ google_subject: string }>(
      this.#storage.sql,
      "SELECT google_subject FROM sign_ins WHERE lower(email) = ? ORDER BY member_id LIMIT 1",
      address,
    );
    const subject = known?.google_subject ?? `dev:${address}`;
    return this.join({ subject, email: address, name: address.split("@")[0] ?? "" }, add);
  }

  /** Google's id for the account a member signs in with, or null for someone who isn't one. */
  googleSubjectOf(memberId: string): string | null {
    const found = first<{ google_subject: string }>(
      this.#storage.sql,
      "SELECT google_subject FROM sign_ins WHERE member_id = ?",
      memberId,
    );
    return found?.google_subject ?? null;
  }

  /** The ids of whoever signs in with an email. */
  membersWith(email: string): string[] {
    return this.#storage.sql
      .exec<{ id: string }>(
        "SELECT member_id AS id FROM sign_ins WHERE lower(email) = ?",
        email.trim().toLowerCase(),
      )
      .toArray()
      .map(({ id }) => id);
  }

  /** Which of these members have left the household, being off its allowlist. */
  whoLeft(memberIds: readonly string[]): string[] {
    return this.#storage.sql
      .exec<{ id: string; email: string }>(
        "SELECT member_id AS id, email FROM sign_ins WHERE member_id IN (SELECT value FROM json_each(?))",
        JSON.stringify(memberIds),
      )
      .toArray()
      .filter(({ email }) => hasLeftAllowlist(email, this.#householdId))
      .map(({ id }) => id);
  }

  /** Takes an email off this household's allowlist on a local backend until it restarts. */
  removeFromAllowlistLocally(email: string): void {
    removeFromAllowlistLocally(email, this.#householdId);
  }
}
