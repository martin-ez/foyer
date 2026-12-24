// Copies the household to R2 now, beside its weekly copies, through the backend at FOYER_BACKEND_URL
// with RESTORE_TOKEN.
import { setTimeout as wait } from "node:timers/promises";
import { ask, fail, householdAddress } from "./ask.mjs";

if (process.argv.length > 2) fail("Copying takes no arguments.");
householdAddress();

let made = await ask("/copy", { start: true });
console.log(`Copying the household as ${made.copying}…`);
while (made.copying) {
  await wait(1000);
  made = await ask("/copy", {});
}
console.log(`Copied. To load it, run the restore script with --copy ${made.done}.`);
