// Takes a step of the household's move to the new app, or of its way back, through the backend at
// FOYER_BACKEND_URL with RESTORE_TOKEN: status, copy, freeze, unfreeze, switch or go-back. Each can
// be taken again. `freeze --anyway` doesn't wait for what Google is still owed.
import { parseArgs } from "node:util";
import { ask, confirm, fail, householdAddress } from "./ask.mjs";

const { values, positionals } = parseArgs({
  options: { anyway: { type: "boolean" }, yes: { type: "boolean" } },
  allowPositionals: true,
});
const backend = householdAddress();
const [step] = positionals;

const steps = {
  status: say,
  copy,
  freeze: () =>
    take(
      `Freeze today's Foyer at ${backend}? Everyone can still read it, and nobody can change it until it's unfrozen.`,
      { anyway: values.anyway === true },
    ),
  unfreeze: () => take(`Let everyone change today's Foyer at ${backend} again?`),
  switch: () =>
    take(
      `Open the new app at ${backend} for everyone, with the last conversion? Today's Foyer stays frozen.`,
    ),
  "go-back": async () => {
    await take(
      `Open today's Foyer at ${backend} for everyone again? It won't have what was written in the new app since the switch.`,
    );
    console.log(
      `Sign in, then open ${backend}/since-the-switch.html for what was written since. Each member sees their own.`,
    );
  },
};

if (positionals.length !== 1 || !Object.hasOwn(steps, step)) {
  fail(`Say which step: ${Object.keys(steps).join(", ")}.`);
}
await steps[step]();

async function take(question, options = {}) {
  if (!values.yes) await confirm(question, step, "Nothing was changed.");
  await say(await ask("/switch", { step, ...options }));
}

async function copy() {
  let made = await ask("/switch", { step, start: true });
  console.log(`Copying today's Foyer as ${made.copying}…`);
  while (made.copying) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    made = await ask("/switch", { step });
  }
  console.log(`Copied. To load it, run the restore script with --copy ${made.done}.`);
}

async function say(standing) {
  const { frozenAt, switchedAt, wentBackAt, devices, owesGoogle, notReady } =
    standing ?? (await ask("/switch", { step: "status" }));
  if (switchedAt !== null) {
    console.log(`The household switched to the new app at ${timeOf(switchedAt)}.`);
  } else {
    if (wentBackAt !== null) console.log(`The household went back at ${timeOf(wentBackAt)}.`);
    console.log("Today's app opens at Foyer's usual address.");
  }
  console.log(
    frozenAt === null
      ? "Today's Foyer can be changed."
      : `Today's Foyer is frozen, since ${timeOf(frozenAt)}.`,
  );
  console.log(
    devices === 1
      ? "1 device has today's Foyer open."
      : `${devices} devices have today's Foyer open.`,
  );
  if (owesGoogle) console.log("Something still waits to be written to Google.");
  if (switchedAt === null) {
    console.log(notReady ?? "The last conversion passed every check, and nothing changed since.");
  }
}

function timeOf(at) {
  return `${new Date(at).toLocaleString()} here`;
}
