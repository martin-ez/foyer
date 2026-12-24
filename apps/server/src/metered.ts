/** How many rows something read and wrote, as Cloudflare counts them. */
export type RowsUsed = { read: number; written: number };

/** A store's storage that counts the rows used through it, for what has a share of the free plan of
 *  its own. */
export function metered(storage: DurableObjectStorage): {
  storage: DurableObjectStorage;
  used: () => RowsUsed;
} {
  const cursors: Pick<SqlStorageCursor<never>, "rowsRead" | "rowsWritten">[] = [];
  const { sql } = storage;
  const exec: SqlStorage["exec"] = (query, ...values) => {
    const cursor = sql.exec(query, ...values);
    cursors.push(cursor);
    return cursor as never;
  };
  return {
    storage: standingIn(storage, { sql: standingIn(sql, { exec }) }),
    used: () => ({
      read: cursors.reduce((sum, { rowsRead }) => sum + rowsRead, 0),
      written: cursors.reduce((sum, { rowsWritten }) => sum + rowsWritten, 0),
    }),
  };
}

function standingIn<Real extends object>(real: Real, instead: Partial<Real>): Real {
  return new Proxy(real, {
    get(_, name) {
      if (name in instead) return Reflect.get(instead, name);
      const value: unknown = Reflect.get(real, name, real);
      return typeof value === "function" ? value.bind(real) : value;
    },
  });
}
