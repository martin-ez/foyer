// Rolls the household back to a moment in the last 30 days, with `--at <time>`, or loads one of its
// weekly copies, with `--copy <date>` or `--copy latest`, through the backend at FOYER_BACKEND_URL
// with RESTORE_TOKEN.
import { parseArgs } from "node:util";
import { ask, confirm, fail, householdAddress } from "./ask.mjs";

const { values } = parseArgs({
  options: { at: { type: "string" }, copy: { type: "string" }, yes: { type: "boolean" } },
});
const backend = householdAddress();

if ((values.at === undefined) === (values.copy === undefined)) {
  fail(
    "Say either --at <time>, such as --at 2026-12-08T21:30:00Z, or --copy <date>, such as --copy 2026-12-06 or --copy latest.",
  );
}

if (values.at !== undefined) await rollBack(values.at);
else await loadCopy(values.copy);

async function rollBack(text) {
  const at = new Date(text);
  if (Number.isNaN(at.getTime())) fail(`“${text}” isn't a time. Write it as 2026-12-08T21:30:00Z.`);
  const before = new Date();
  await confirmRestoring(
    `Roll ${backend} back to ${at.toISOString()} (${at.toLocaleString()} here)? Everything after it is lost for everyone.`,
  );
  const { generation } = await restore({ at: at.toISOString() });
  console.log(`Rolled back. The household's new generation is ${generation}.`);
  console.log(
    `Open apps download the household again. To undo, roll back to ${before.toISOString()}.`,
  );
}

async function loadCopy(asked) {
  const name = asked === "latest" ? await latestCopy() : asked;
  await confirmRestoring(
    `Load the copy ${name} into ${backend}, in place of everything it holds? Everything after the copy is lost for everyone, and everyone connects Google again.`,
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

async function latestCopy() {
  const { copies } = await restore({ list: true });
  if (copies.length === 0) fail("There are no finished copies.");
  return copies[0];
}

function restore(body) {
  return ask("/restore", body);
}

async function confirmRestoring(question) {
  if (!values.yes) await confirm(question, "restore", "Nothing was restored.");
}
