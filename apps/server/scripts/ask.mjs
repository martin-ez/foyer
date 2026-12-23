import { createInterface } from "node:readline/promises";

const backend = process.env.FOYER_BACKEND_URL?.replace(/\/+$/, "");
const token = process.env.RESTORE_TOKEN;
const deploySpreadsFor = Number(process.env.DEPLOY_SPREADS_FOR_SECONDS ?? 0) * 1000;
const strays = [401, 404];

/** The address of the household that a script is for, from FOYER_BACKEND_URL, with RESTORE_TOKEN set
 *  too. Ends the script when either is missing. */
export function householdAddress() {
  if (!backend)
    fail(
      "Set FOYER_BACKEND_URL to the household's address, such as https://foyer.<subdomain>.workers.dev.",
    );
  if (!token) fail("Set RESTORE_TOKEN to the Worker's RESTORE_TOKEN secret.");
  return backend;
}

/** What the backend answers at a path, trying again when it can't be reached. Ends the script when
 *  it refuses. For DEPLOY_SPREADS_FOR_SECONDS, if set, it also tries again when the deployment
 *  before, or none, answers in its place, as happens now and then just after a deploy. */
export async function ask(path, body) {
  const straysUntil = Date.now() + deploySpreadsFor;
  for (let tries = 1; ; tries++) {
    let response;
    try {
      response = await fetch(`${backend}${path}`, {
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
    if (strays.includes(response.status) && Date.now() < straysUntil) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      tries -= 1;
      continue;
    }
    if (response.status >= 500 && tries < 5) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * tries));
      continue;
    }
    fail(await response.text());
  }
}

/** Goes on only once the owner types a word, and otherwise ends the script. */
export async function confirm(question, word, otherwise) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question}\nType “${word}” to go on: `);
  prompt.close();
  if (answer.trim() !== word) fail(otherwise);
}

/** Ends the script, saying why. */
export function fail(message) {
  console.error(message);
  process.exit(1);
}
