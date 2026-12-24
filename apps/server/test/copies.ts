import { env } from "cloudflare:workers";
import { backendUrl, requestBackendWith } from "./backend";

const restoreToken = "restore-token";

/** The bucket the household's stores are copied to. */
export const backups = (env as unknown as { BACKUPS: R2Bucket }).BACKUPS;

/** Deletes everything in the bucket. */
export async function emptyBucket(): Promise<void> {
  for (;;) {
    const listed = await backups.list();
    if (listed.objects.length === 0) return;
    await backups.delete(listed.objects.map(({ key }) => key));
  }
}

/** The keys in the bucket that start with a prefix, in order. */
export async function keys(prefix = ""): Promise<string[]> {
  return (await backups.list({ prefix })).objects.map(({ key }) => key).sort();
}

/** What a finished copy says of itself. */
export type Manifest = {
  seq: number;
  migration: number;
  tables: Record<string, number>;
  startedAt: string;
  finishedAt: string;
};

/** A copy's manifest, or null for one that isn't finished. */
export async function manifestOf(name: string): Promise<Manifest | null> {
  const object = await backups.get(`${name}/manifest.json`);
  return object ? object.json<Manifest>() : null;
}

/** The rows in a chunk of a copy, or none for a chunk that isn't there. */
export async function linesOf(key: string): Promise<Record<string, unknown>[]> {
  const object = await backups.get(key);
  const text = (await object?.text()) ?? "";
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));
}

/** A table's rows in a finished copy. */
export async function rowsOf(name: string, table: string): Promise<Record<string, unknown>[]> {
  const chunks = (await manifestOf(name))?.tables[table] ?? 0;
  const rows: Record<string, unknown>[] = [];
  for (let chunk = 1; chunk <= chunks; chunk++) {
    rows.push(...(await linesOf(`${name}/${table}/${chunk}.jsonl`)));
  }
  return rows;
}

type AskedWith = { token?: string; method?: string; secret?: string; text?: string };

/** Asks the backend to restore something, as the owner's script does. */
export function restore(body: unknown, init?: AskedWith): Promise<Response> {
  return askAsOwner("/restore", body, init);
}

/** Asks the backend for a copy now, or what became of the last one, as the owner's script does. */
export function askForCopy(body: unknown, init?: AskedWith): Promise<Response> {
  return askAsOwner("/copy", body, init);
}

function askAsOwner(path: string, body: unknown, init: AskedWith = {}): Promise<Response> {
  const { token = restoreToken, method = "POST", secret = restoreToken } = init;
  const settings: Partial<Cloudflare.Env> & { RESTORE_TOKEN: string } = { RESTORE_TOKEN: secret };
  return requestBackendWith(settings, `${backendUrl}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: method === "POST" ? (init.text ?? JSON.stringify(body)) : undefined,
  });
}

/** Loads a copy from its first step to its last, and gives how many it took. */
export async function loadCopy(name: string): Promise<number> {
  for (let steps = 1; steps <= 200; steps++) {
    const response = await restore({ copy: name });
    if (!response.ok) throw new Error(await response.text());
    const step = await response.json<{ done: boolean }>();
    if (step.done) return steps;
  }
  throw new Error(`Loading ${name} didn't finish`);
}
