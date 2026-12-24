// Takes steps of the switch to the new app in the local household, those that STEPS names, in order,
// such as "freeze convert switch". "copy" copies the store the household uses and "load" loads that
// copy, as a restore does. "back" goes back to today's app from wherever the switch got to.
function ask(path, body) {
  const response = http.post(`${BACKEND}${path}`, {
    headers: { Authorization: `Bearer ${RESTORE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status !== 200) {
    throw new Error(`The local backend answered ${response.status} to ${path}: ${response.body}`);
  }
  return json(response.body);
}

const steps = {
  freeze: () => ask("/switch", { step: "freeze", anyway: true }),
  convert() {
    let step = ask("/convert", { start: "" });
    while (!step.done) step = ask("/convert", {});
    const failed = step.checks.filter(({ passed }) => !passed).map(({ name }) => name);
    if (failed.length > 0) throw new Error(`The conversion failed: ${failed.join(", ")}`);
  },
  switch: () => ask("/switch", { step: "switch" }),
  copy() {
    let made = ask("/switch", { step: "copy", start: true });
    while (made.copying) made = ask("/switch", { step: "copy" });
    output.copy = made.done;
  },
  load() {
    while (!ask("/restore", { copy: output.copy }).done);
  },
  back() {
    const { frozenAt, switchedAt } = ask("/switch", { step: "status" });
    if (switchedAt !== null) ask("/switch", { step: "go-back" });
    else if (frozenAt !== null) ask("/switch", { step: "unfreeze" });
  },
};

for (const step of STEPS.split(" ")) steps[step]();
