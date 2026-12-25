import { first, insert } from "./act";
import { hashSecret, newSecret } from "./secrets";

const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;

/** How long a key lasts that an app gets for its refresh key. */
export const hourlyKeyLifetime = hour;

/** How long a refresh key lasts without being used. */
export const refreshKeyLifetime = 90 * day;

/** How long a refresh key still works once a key it gave was used, for an app that asked twice at
 *  once. Used later than that, someone else may have a copy of it. */
export const spentKeyGrace = minute;

const kinds = { lasting: 0, hourly: 1, refresh: 2 } as const;

/** What a key does: makes calls for as long as its connection lasts, makes them for an hour, or
 *  only gets the next two keys. */
export type KeyKind = keyof typeof kinds;

/** The keys an app that signed in gets, which are never given again. */
export type AppKeys = { key: string; refreshKey: string };

/** New keys for an app, and the hashes that are kept of them. */
export type NewAppKeys = AppKeys & { keyHash: string; refreshKeyHash: string };

/** A key as it's kept, besides its hash. */
export type KeptKey = { givenFor: string | null; spentAt: number | null };

/** Makes a key for calls. */
export function newKey(): string {
  return `foyer_${newSecret()}`;
}

/** Makes the keys that an app gets, without keeping them yet. */
export async function newAppKeys(): Promise<NewAppKeys> {
  const key = newKey();
  const refreshKey = `foyer_refresh_${newSecret()}`;
  const [keyHash, refreshKeyHash] = await Promise.all([hashSecret(key), hashSecret(refreshKey)]);
  return { key, refreshKey, keyHash, refreshKeyHash };
}

/** Finds the connection a key of one of these kinds belongs to, as a condition on a query that
 *  joins `connection_keys`. It takes the key's hash and the time. */
export function isWorkingKey(...wanted: KeyKind[]): string {
  return `connection_keys.key_hash = ?1
    AND connection_keys.kind IN (${wanted.map((kind) => kinds[kind]).join(", ")})
    AND (connection_keys.expires_at IS NULL OR connection_keys.expires_at > ?2)`;
}

/** Keeps the key of a connection that has only one, for as long as it lasts. */
export function keepLastingKey(sql: SqlStorage, connectionId: string, keyHash: string): void {
  insert(sql, "connection_keys", {
    key_hash: keyHash,
    connection_id: connectionId,
    kind: kinds.lasting,
  });
}

/** Keeps an app's new keys, given for a refresh key or for its member's yes, and erases those of its
 *  connection that no longer work. */
export function keepAppKeys(
  sql: SqlStorage,
  connectionId: string,
  { keyHash, refreshKeyHash }: NewAppKeys,
  givenFor: string | null,
  now: number,
): void {
  sql.exec(
    "DELETE FROM connection_keys WHERE connection_id = ? AND expires_at <= ?",
    connectionId,
    now,
  );
  const given = { connection_id: connectionId, given_for: givenFor };
  insert(sql, "connection_keys", {
    ...given,
    key_hash: keyHash,
    kind: kinds.hourly,
    expires_at: now + hourlyKeyLifetime,
  });
  insert(sql, "connection_keys", {
    ...given,
    key_hash: refreshKeyHash,
    kind: kinds.refresh,
    expires_at: now + refreshKeyLifetime,
  });
}

/** Notes that a key was used, which shows that its app got it: the refresh key it was given for is
 *  spent. */
export function noteKeyUsed(
  sql: SqlStorage,
  keyHash: string,
  { givenFor }: KeptKey,
  now: number,
): void {
  if (givenFor === null) return;
  sql.exec(
    "UPDATE connection_keys SET spent_at = ? WHERE key_hash = ? AND spent_at IS NULL",
    now,
    givenFor,
  );
  sql.exec("UPDATE connection_keys SET given_for = NULL WHERE key_hash = ?", keyHash);
}

/** Whether a refresh key was spent long enough ago that nobody should still use it. */
export function isLongSpent({ spentAt }: KeptKey, now: number): boolean {
  return spentAt !== null && now >= spentAt + spentKeyGrace;
}

/** Erases every key of a connection, so that it can't be brought back. */
export function eraseKeys(sql: SqlStorage, connectionId: string): void {
  sql.exec("DELETE FROM connection_keys WHERE connection_id = ?", connectionId);
}

/** Whether a connection has a key left that could work. */
export function hasKeys(sql: SqlStorage, connectionId: string, now: number): boolean {
  return (
    first(
      sql,
      `SELECT 1 AS found FROM connection_keys
       WHERE connection_id = ? AND (expires_at IS NULL OR expires_at > ?)`,
      connectionId,
      now,
    ) !== null
  );
}
