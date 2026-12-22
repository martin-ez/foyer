// Rolls the household back to a moment in the last 30 days, with `--at <time>`, or loads one of its
// weekly copies, with `--copy <date>` or `--copy latest`, through the backend at FOYER_BACKEND_URL
// with RESTORE_TOKEN.
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { at: { type: "string" }, copy: { type: "string" }, yes: { type: "boolean" } },
});
const backend = process.env.FOYER_BACKEND_URL?.replace(/\/+$/, "");
const token = process.env.RESTORE_TOKEN;

if (!backend)
  fail(
    "Set FOYER_BACKEND_URL to the household's address, such as https://foyer.<subdomain>.workers.dev.",
  );
if (!token) fail("Set RESTORE_TOKEN to the Worker's RESTORE_TOKEN secret.");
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
  await confirm(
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
  await confirm(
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

async function restore(body) {
  for (let tries = 1; ; tries++) {
    let response;
    try {
      response = await fetch(`${backend}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (tries < 5) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * tries));
        continue;
      }
      fail(`The backend doesn't answer at ${backend}: ${error.message}`);
    }
    if (response.ok) return response.json();
    if (response.status >= 500 && tries < 5) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * tries));
      continue;
    }
    fail(await response.text());
  }
}

async function confirm(question) {
  if (values.yes) return;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question}\nType “restore” to go on: `);
  prompt.close();
  if (answer.trim() !== "restore") fail("Nothing was restored.");
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
