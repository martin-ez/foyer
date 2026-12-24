import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startRecorder } from "./search-recorder.mjs";
import { answering } from "./test-backend.mjs";

const running = [];

afterEach(() => {
  for (const each of running.splice(0)) each.close();
});

const said = (content, neurons = 5) => ({
  result: { choices: [{ message: { content } }], usage: { neurons } },
});

const meant = (...embeddings) => ({
  result: { data: embeddings.map((embedding, index) => ({ index, embedding })) },
});

async function recorderWith(recorded, ...answers) {
  const file = join(mkdtempSync(join(tmpdir(), "recorder-")), "answers.jsonl");
  if (recorded) writeFileSync(file, recorded.map((each) => `${JSON.stringify(each)}\n`).join(""));
  const cloudflare = await answering(...answers);
  const recorder = await startRecorder({
    file,
    run: `${cloudflare.address}/run`,
    token: "token",
    busyFor: 1,
  });
  running.push(cloudflare, recorder);
  const ask = async (model, input, ...keys) => {
    const body = JSON.stringify({ model, input, keys });
    const response = await fetch(recorder.address, { method: "POST", body });
    return response.ok ? response.json() : response.text();
  };
  const kept = () => readFileSync(file, "utf8").split("\n").filter(Boolean).map(JSON.parse);
  return { ...recorder, ask, kept, asked: cloudflare.asked };
}

const numbersOf = ({ meaning }) => [
  ...new Int16Array(new Uint8Array(Buffer.from(meaning, "base64")).buffer),
];

describe("the recorder of what search asks the models", () => {
  it("asks Cloudflare once for each thing, and counts the units", async () => {
    const { ask, asked, news } = await recorderWith(null, said("1, 2"));

    const first = await ask("picker", { messages: ["pick"] }, "pick");
    const second = await ask("picker", { messages: ["pick"] }, "pick");

    expect([first, second]).toEqual([
      [{ key: "pick", said: "1, 2" }],
      [{ key: "pick", said: "1, 2" }],
    ]);
    expect(asked).toEqual([
      { method: "POST", url: "/run/picker", token: "Bearer token", body: { messages: ["pick"] } },
    ]);
    expect(news).toEqual({ answers: 1, units: 5 });
  });

  it("asks only for the texts that aren't recorded, and gives all in order", async () => {
    const cat = { key: "cat", meaning: "AAA=" };
    const { ask, asked } = await recorderWith([cat], meant([0.5, -1], [0, 0.25]));

    const answers = await ask("meaner", { input: ["a", "cat", "b"] }, "a", "cat", "b");

    expect(asked[0].body).toEqual({ input: ["a", "b"] });
    expect(answers.map(({ key }) => key)).toEqual(["a", "cat", "b"]);
    expect(answers.map(numbersOf)).toEqual([[16_384, -32_767], [0], [0, 32_767]]);
  });

  it("keeps everything, or only what was asked this time, in the same order each time", async () => {
    const recorded = ["b", "a"].map((key) => ({ key, said: "NONE" }));
    const { ask, keep, kept } = await recorderWith(recorded, said("1"));
    await ask("picker", {}, "c");
    await ask("picker", {}, "a");

    keep(false);
    const everything = kept().map(({ key }) => key);
    keep(true);

    expect(everything).toEqual(["a", "b", "c"]);
    expect(kept().map(({ key }) => key)).toEqual(["a", "c"]);
  });

  it("tries again when Cloudflare is busy, and says when it refuses", async () => {
    const busy = { status: 429, text: "3040: busy" };
    const usedUp = { status: 429, text: "4006: used up" };
    const { ask } = await recorderWith(null, busy, said("1"), usedUp);

    expect(await ask("picker", {}, "a")).toEqual([{ key: "a", said: "1" }]);
    expect(await ask("picker", {}, "b")).toContain("4006: used up");
  });
});
