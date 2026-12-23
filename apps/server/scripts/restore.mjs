// Rolls the store the household uses back to a moment in the last 30 days, with `--at <time>`, or
// loads one of its weekly copies, with `--copy <name>` or `--copy latest`, through the backend at
// FOYER_BACKEND_URL with RESTORE_TOKEN.
import { parseArgs } from "node:util";
import { ask, confirm, fail, householdAddress } from "./ask.mjs";

const { values } = parseArgs({
  options: { at: { type: "string" }, copy: { type: "string" }, yes: { type: "boolean" } },
});
const backend = householdAddress();

if ((values.at === undefined) === (values.copy === undefined)) {
  fail(
    "Say either --at <time>, such as --at 2026-12-08T21:30:00Z, or --copy <name>, such as --copy 2026-12-06 or --copy latest.",
  );
}

if (values.at !== undefined) await rollBack(values.at);
else await loadCopy(values.copy);

async function rollBack(text) {
  const at = new Date(text);
  if (Number.isNaN(at.getTime())) fail(`“${text}” isn't a time. Write it as 2026-12-08T21:30:00Z.`);
  const { hasSwitched } = await restore({ list: true });
  const before = new Date();
  await confirmRestoring(
    `Roll ${storeIn(hasSwitched)} at ${backend} back to ${at.toISOString()} (${at.toLocaleString()} here)? Everything after it is lost for everyone.`,
  );
  const { generation } = await restore({ at: at.toISOString() });
  console.log(`Rolled back. The household's new generation is ${generation}.`);
  console.log(
    `Open apps download the household again. To undo, roll back to ${before.toISOString()}.`,
  );
}

async function loadCopy(asked) {
  const { copies, hasSwitched } = await restore({ list: true });
  const store = storeIn(hasSwitched);
  const name = asked === "latest" ? copies[0] : asked;
  if (name === undefined) fail(`There are no finished copies of ${store}.`);
  await confirmRestoring(
    `Load the copy ${name} into ${store} at ${backend}, in place of everything it holds? Everything after the copy is lost for everyone, and everyone connects Google again.`,
  );
  for (;;) {
    const { loaded, chunks, done } = await restore({ copy: name });
    if (done) break;
    console.log(`Loaded ${loaded} of ${chunks} chunks.`);
  }
  console.log(
    `Loaded ${name}. Open apps download the household again, and members connect Google again.`,
  );
}

function storeIn(hasSwitched) {
  return hasSwitched ? "the new app's store" : "today's store";
}

function restore(body) {
  return ask("/restore", body);
}

async function confirmRestoring(question) {
  if (!values.yes) await confirm(question, "restore", "Nothing was restored.");
}
