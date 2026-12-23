const pieceLength = 500_000;

/** Keeps a value under a name beside the store's tables, in pieces small enough to store. */
export function keep(kv: SyncKvStorage, name: string, value: unknown): void {
  forget(kv, name);
  const text = JSON.stringify(value);
  for (let at = 0; at < text.length; at += pieceLength) {
    kv.put(`${name}/${at / pieceLength}`, text.slice(at, at + pieceLength));
  }
}

/** A value kept under a name, or null when there's none. */
export function kept<Value>(kv: SyncKvStorage, name: string): Value | null {
  let text = "";
  for (let piece = 0; ; piece += 1) {
    const next = kv.get<string>(`${name}/${piece}`);
    if (next === undefined) break;
    text += next;
  }
  return text === "" ? null : (JSON.parse(text) as Value);
}

/** Forgets what's kept under a name. */
export function forget(kv: SyncKvStorage, name: string): void {
  for (const [key] of [...kv.list({ prefix: `${name}/` })]) kv.delete(key);
}
