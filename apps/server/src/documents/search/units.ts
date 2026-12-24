import { first } from "../act";

const hour = 60 * 60 * 1000;

const hoursKept = 24;

/** Counts units of Workers AI that a model's answer took, and forgets those from over a day ago. */
export function countUnits(sql: SqlStorage, units: number, now: number): void {
  const thisHour = Math.floor(now / hour);
  sql.exec("DELETE FROM search_units WHERE hour < ?", thisHour - hoursKept);
  if (units === 0) return;
  sql.exec(
    `INSERT INTO search_units (hour, units) VALUES (?, ?)
     ON CONFLICT DO UPDATE SET units = units + excluded.units`,
    thisHour,
    units,
  );
}

/** How many units the household took in the last 24 hours, counting the hour they started in
 *  whole. */
export function unitsTaken(sql: SqlStorage, now: number): number {
  return (
    first<{ units: number | null }>(
      sql,
      "SELECT sum(units) AS units FROM search_units WHERE hour >= ?",
      Math.floor(now / hour) - hoursKept,
    )?.units ?? 0
  );
}
