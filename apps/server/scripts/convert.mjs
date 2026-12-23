// Converts the household at FOYER_BACKEND_URL into the new app's store, with RESTORE_TOKEN, and says
// which checks passed, but nothing the household holds. Fails when a check does, unless given
// `--allow-failed`. `--calendar-pages <space>` names the shared space for what's on calendar pages.
import { parseArgs } from "node:util";
import { ask, confirm, fail, householdAddress } from "./ask.mjs";

const { values } = parseArgs({
  options: {
    "calendar-pages": { type: "string", default: "" },
    "allow-failed": { type: "boolean" },
    yes: { type: "boolean" },
  },
});
const backend = householdAddress();
const doing = {
  series: "Reading repeating events from Google",
  rows: "Converting",
  ink: "Copying ink",
  pictures: "Copying pictures",
  checks: "Checking",
  "checking pictures": "Checking pictures",
  "checking ink": "Checking ink",
};

if (!values.yes) {
  await confirm(
    `Convert ${backend} into the new app's store, in place of everything that store holds? Today's store stays as it is.`,
    "convert",
    "Nothing was converted.",
  );
}

let step = await ask("/convert", { start: values["calendar-pages"] });
for (let said = ""; !step.done; step = await ask("/convert", {})) {
  if (step.doing !== said) console.log(`${doing[step.doing]}…`);
  said = step.doing;
}
for (const { name, passed } of step.checks) console.log(`${passed ? "✓" : "✕"} ${name}`);
console.log(`Sign in, then open ${backend}/conversion.html for the report.`);
const failed = step.checks.filter(({ passed }) => !passed).length;
if (failed > 0) {
  const verdict = `${failed} of ${step.checks.length} checks failed.`;
  if (values["allow-failed"]) console.log(verdict);
  else fail(verdict);
}
