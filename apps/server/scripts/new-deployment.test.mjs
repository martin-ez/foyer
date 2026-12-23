import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { untilItTakes } from "./new-deployment.mjs";

let backend;

afterEach(() => backend?.close());

async function backendTaking(...tokenForEachRequest) {
  const asked = [];
  backend = createServer((request, response) => {
    const takes =
      tokenForEachRequest.length > 1 ? tokenForEachRequest.shift() : tokenForEachRequest[0];
    asked.push(takes);
    const taken = request.headers.authorization === `Bearer ${takes}`;
    response.writeHead(taken ? 200 : 401).end(taken ? "{}" : "That isn't the restore token.");
  });
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  return { asked, address: `http://127.0.0.1:${backend.address().port}` };
}

describe("waiting for a new deployment", () => {
  it("goes on once the backend takes the new token", async () => {
    const { address } = await backendTaking("new");

    expect(await untilItTakes("new", address, { every: 1 })).toBeNull();
  });

  it("waits while the deployment it replaced still answers, now and then too", async () => {
    const { asked, address } = await backendTaking("old", "new", "old", "new");

    expect(await untilItTakes("new", address, { every: 1 })).toBeNull();
    expect(asked).toEqual(["old", "new", "old", "new", "new", "new"]);
  });

  it("says the last answer when the new one never does", async () => {
    const { address } = await backendTaking("old");

    expect(await untilItTakes("new", address, { within: 20, every: 1 })).toBe(
      "401 That isn't the restore token.",
    );
  });
});
