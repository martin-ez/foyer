import { newId } from "@foyer/shared/documents";
import { hasLeftAllowlist, isOnAllowlist, removeFromAllowlistLocally } from "../allowlist";
import { CaptureKeys } from "../capture-keys";
import { type Member, Sessions } from "../sessions";
import type { MovedSignIns } from "../switch/new-store";
import { first, insert } from "./act";

/** A Google account that signed in: Google's id for it, its email and its owner's first name. */
export type Account = { subject: string; email: string; name: string };

/** When the household switched to this store, the number of its last change then, and when it went
 *  back to today's, or null while it hasn't. */
export type Switched = { at: number; seq: number; wentBackAt: number | null };

const switchedKey = "switched";

const people = `(SELECT members.id, members.name, sign_ins.email
  FROM members JOIN sign_ins ON sign_ins.member_id = members.id)`;

/** Who can sign in to the household, once it has switched to this store: today's store keeps them
 *  until then, and again after going back. None of it is ever sent to a device. */
export class SignIns {
  readonly sessions: Sessions;
  readonly captureKeys: CaptureKeys;
  readonly #storage: DurableObjectStorage;
  readonly #householdId: string;

  /** `householdId` names the household whose allowlist lets people in. */
  constructor(storage: DurableObjectStorage, householdId: string) {
    this.#storage = storage;
    this.#householdId = householdId;
    this.sessions = new Sessions(storage.sql, householdId, people);
    this.captureKeys = new CaptureKeys(storage, householdId, people);
  }

  /** When the household last switched to this store, or null when it never did. */
  get switched(): Switched | null {
    return this.#storage.kv.get<Switched>(switchedKey) ?? null;
  }

  /** Whether this store keeps the household's sign-ins now. */
  get areHere(): boolean {
    return this.switched?.wentBackAt === null;
  }

  /** Takes today's sign-ins at the switch, in place of any it took before. `seq` is the number of
   *  the store's last change. */
  take({ people, sessions, captureKeys }: MovedSignIns, at: number, seq: number): void {
    const { sql, kv } = this.#storage;
    this.#storage.transactionSync(() => {
      for (const [table, rows] of [
        ["sign_ins", people],
        ["sessions", sessions],
        ["capture_keys", captureKeys],
      ] as const) {
        sql.exec(`DELETE FROM ${table}`);
        for (const row of rows) insert(sql, table, row);
      }
      kv.put(switchedKey, { at, seq, wentBackAt: null } satisfies Switched);
    });
  }

  /** Marks that the household went back to today's store, unless it's there already, and says
   *  whether it did. */
  wentBack(at: number): boolean {
    const { switched } = this;
    if (!switched || switched.wentBackAt !== null) return false;
    this.#storage.kv.put(switchedKey, { ...switched, wentBackAt: at } satisfies Switched);
    return true;
  }

  /** Forgets that the household ever switched to this store. */
  forgetSwitch(): void {
    this.#storage.kv.delete(switchedKey);
  }

  /** Lets a Google account in when its email is on the allowlist, as the member who signed in with
   *  it before, or as a new one, whom `add` adds to the household. Null for one not let in. */
  join({ subject, email, name }: Account, add: (member: Member) => void): Member | null {
    if (!isOnAllowlist(email, this.#householdId)) return null;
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
  joinWithoutGoogle(email: string, add: (member: Member) => void): Member | null {
    const address = email.trim().toLowerCase();
    if (!isOnAllowlist(address, this.#householdId)) return null;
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
