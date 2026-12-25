import { newId, titleProblem } from "@foyer/shared";
import { hasLeftAllowlist, isOnAllowlist } from "./allowlist";
import { utcDay } from "./days";
import { hashSecret, newSecret } from "./secrets";

const day = 24 * 60 * 60 * 1000;

/** How many captures a key can make in a day, by UTC, before the household refuses the rest. */
export const dailyCaptureLimit = 100;

/** A member's capture key, as they see it: when it was made, and when it was last used, to within
 *  a day, or null when it never was. */
export type CaptureKey = { createdAt: number; lastUsedAt: number | null };

/** What became of a capture, which is `on-hold` while the allowlist is missing, malformed or empty.
 *  A problem is a sentence for whoever made it. */
export type Captured = "captured" | "unauthenticated" | "on-hold" | "limited" | { problem: string };

/** The keys that add tasks to members' Inboxes from outside the app, in a store's `capture_keys`
 *  table. */
export class CaptureKeys {
  readonly #storage: DurableObjectStorage;
  readonly #householdId: string;
  readonly #people: string;

  /** `people` and `householdId` are as `Sessions` takes them. */
  constructor(storage: DurableObjectStorage, householdId: string, people: string) {
    this.#storage = storage;
    this.#householdId = householdId;
    this.#people = people;
  }

  /** Makes a capture key for a member, replacing any key they had, and returns it. Only its hash is
   *  kept, as sessions' are. */
  async make(memberId: string): Promise<string> {
    const key = newSecret();
    const tokenHash = await hashSecret(key);
    const { sql } = this.#storage;
    this.#storage.transactionSync(() => {
      this.remove(memberId);
      sql.exec(
        "INSERT INTO capture_keys (id, member_id, token_hash, created_at) VALUES (?, ?, ?, ?)",
        newId(),
        memberId,
        tokenHash,
        Date.now(),
      );
    });
    return key;
  }

  /** Removes a member's capture key, if they have one. */
  remove(memberId: string): void {
    this.#storage.sql.exec("DELETE FROM capture_keys WHERE member_id = ?", memberId);
  }

  /** A member's capture key, or null when they have none. */
  of(memberId: string): CaptureKey | null {
    const [key] = this.#storage.sql
      .exec<{ created_at: number; last_used_at: number | null }>(
        "SELECT created_at, last_used_at FROM capture_keys WHERE member_id = ?",
        memberId,
      )
      .toArray();
    return key ? { createdAt: key.created_at, lastUsedAt: key.last_used_at } : null;
  }

  /** Has `add` add a task with a trimmed title for a key's member, and counts it among the key's
   *  captures that day, by UTC. The key must be current, its member on the allowlist, and under the
   *  day's limit. Moves the key's last use forward, at most once a day. */
  async capture(
    key: string,
    title: string,
    add: (memberId: string, title: string, now: number) => void,
  ): Promise<Captured> {
    const { sql } = this.#storage;
    const now = Date.now();
    const today = utcDay(now);
    const [found] = sql
      .exec<{
        id: string;
        member_id: string;
        email: string;
        last_used_at: number | null;
        captures_day: string | null;
        captures: number;
      }>(
        `SELECT capture_keys.id, capture_keys.member_id, capture_keys.last_used_at,
           capture_keys.captures_day, capture_keys.captures, people.email
         FROM capture_keys JOIN ${this.#people} AS people ON people.id = capture_keys.member_id
         WHERE capture_keys.token_hash = ?`,
        await hashSecret(key),
      )
      .toArray();
    if (!found) return "unauthenticated";
    if (found.last_used_at === null || found.last_used_at <= now - day) {
      sql.exec("UPDATE capture_keys SET last_used_at = ? WHERE id = ?", now, found.id);
    }
    if (!isOnAllowlist(found.email, this.#householdId)) {
      return hasLeftAllowlist(found.email, this.#householdId) ? "unauthenticated" : "on-hold";
    }
    const captures = found.captures_day === today ? found.captures : 0;
    if (captures >= dailyCaptureLimit) return "limited";
    const trimmed = title.trim();
    const problem = trimmed === "" ? "A title can't be blank." : titleProblem(trimmed);
    if (problem) return { problem };
    this.#storage.transactionSync(() => {
      sql.exec(
        "UPDATE capture_keys SET captures = ?, captures_day = ? WHERE id = ?",
        captures + 1,
        today,
        found.id,
      );
      add(found.member_id, trimmed, now);
    });
    return "captured";
  }
}
