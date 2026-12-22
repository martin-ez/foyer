import { Connection } from "./connection";

let pretendingOffline = false;

/** Whether this device reaches Foyer. */
export const connection = new Connection(() => navigator.onLine && !pretendingOffline);

window.addEventListener("online", connection.look);
window.addEventListener("offline", connection.look);

/** Behaves as if this device were offline, or stops, so the Offline sign can be looked at. */
export function pretendOffline(offline: boolean) {
  pretendingOffline = offline;
  connection.look();
}
