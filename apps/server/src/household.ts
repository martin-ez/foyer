import { DurableObject } from "cloudflare:workers";
import { Backups, copyBuckets } from "./backups";
import { migrateHousehold } from "./migrations";

const copiesFolder = "";

/** The paper app's store, with its own SQLite storage. It holds the household as it was before the
 *  new app, which nothing changes any more, and goes on copying itself to R2 every week. */
export class Household extends DurableObject<Env> {
  readonly #backups: Backups;

  constructor(ctx: DurableObjectState, bindings: Env) {
    super(ctx, bindings);
    migrateHousehold(ctx.storage);
    const { copyTo } = copyBuckets(bindings);
    this.#backups = new Backups(ctx.storage, copyTo, {
      folder: copiesFolder,
      latestSeq: (sql) => sql.exec<{ seq: number }>("SELECT seq FROM household").one().seq,
    });
  }

  /** Google's ids for the calendars the paper app made for the household's spaces. */
  spaceCalendars(): string[] {
    return this.ctx.storage.sql
      .exec<{ id: string }>("SELECT google_calendar_id AS id FROM space_calendars")
      .toArray()
      .map(({ id }) => id);
  }

  /** Takes the next step of a copy that's due, and wakes again for the next. */
  override async alarm(): Promise<void> {
    await this.#backups.work();
    const next = this.#backups.nextAt();
    if (next !== null) await this.ctx.storage.setAlarm(Math.max(next, Date.now()));
  }
}
