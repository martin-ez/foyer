import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const triesWhenBusy = 4;

/** Starts a server that answers what a test asks of the models on Workers AI from the recording in
 *  a file, and asks Cloudflare what isn't in it. `run` is Cloudflare's address to run a model at.
 *  `keep` writes the recording again, with only what was asked this time if `onlyAsked`. */
export async function startRecorder({ file, run, token, busyFor = 2000 }) {
  const recorded = new Map(linesOf(file).map((each) => [each.key, each]));
  const asked = new Set();
  const news = { answers: 0, units: 0 };

  const askCloudflare = async (model, input) => {
    for (let tries = 1; ; tries++) {
      const response = await fetch(`${run}/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const said = await response.text();
      if (response.ok) {
        const { result } = JSON.parse(said);
        news.units += result.usage?.neurons ?? 0;
        return result;
      }
      const isBusy = response.status >= 500 || said.includes("3040");
      if (!isBusy || tries === triesWhenBusy) throw new Error(`${response.status}: ${said}`);
      await new Promise((resolve) => setTimeout(resolve, busyFor * tries));
    }
  };

  const answer = async ({ model, input, keys }) => {
    const missing = keys.flatMap((key, index) => (recorded.has(key) ? [] : [{ key, index }]));
    if (missing.length > 0) {
      const texts = input.input && missing.map(({ index }) => input.input[index]);
      const result = await askCloudflare(model, texts ? { ...input, input: texts } : input);
      for (const [index, { key }] of missing.entries()) {
        const meant = result.data?.find((each) => (each.index ?? 0) === index);
        const said = result.choices?.[0]?.message?.content ?? "";
        recorded.set(
          key,
          meant ? { key, meaning: inWholeNumbers(meant.embedding) } : { key, said },
        );
        news.answers += 1;
      }
    }
    for (const key of keys) asked.add(key);
    return keys.map((key) => recorded.get(key));
  };

  const server = createServer(async (request, response) => {
    let body = "";
    for await (const piece of request) body += piece;
    try {
      response.end(JSON.stringify(await answer(JSON.parse(body))));
    } catch (error) {
      response.writeHead(502).end(String(error));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    address: `http://127.0.0.1:${server.address().port}`,
    news,
    keep(onlyAsked) {
      const kept = [...recorded.values()]
        .filter(({ key }) => !onlyAsked || asked.has(key))
        .sort((one, other) => (one.key < other.key ? -1 : 1));
      writeFileSync(file, kept.map((each) => `${JSON.stringify(each)}\n`).join(""));
      return kept.length;
    },
    close: () => server.close(),
  };
}

function linesOf(file) {
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => line !== "").map((line) => JSON.parse(line));
}

function inWholeNumbers(meaning) {
  const most = Math.max(...meaning.map(Math.abs));
  const whole = Int16Array.from(meaning, (value) => Math.round((value / most) * 32_767));
  return Buffer.from(whole.buffer).toString("base64");
}
