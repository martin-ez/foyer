const answersInARow = 3;

/** Waits until a backend just deployed with a new RESTORE_TOKEN takes it, a few times in a row, since
 *  the one it replaced can go on answering for a while. Returns null, or its last answer when it
 *  took too long. */
export async function untilItTakes(token, backend, { within = 2 * 60 * 1000, every = 2000 } = {}) {
  const deadline = Date.now() + within;
  let taken = 0;
  for (;;) {
    const answer = await fetch(`${backend}/restore`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ list: true }),
    }).then(
      async (response) => (response.ok ? null : `${response.status} ${await response.text()}`),
      (error) => error.message,
    );
    taken = answer === null ? taken + 1 : 0;
    if (taken === answersInARow) return null;
    if (Date.now() > deadline) return answer ?? "it only just started answering";
    await new Promise((resolve) => setTimeout(resolve, every));
  }
}
