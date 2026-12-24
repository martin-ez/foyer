import { fromBase64 } from "../src/backups";
import { meaningModel } from "../src/documents/search/models";
import { sha256, toBase64Url } from "../src/secrets";
import recording from "./recorded-answers.jsonl?raw";

/** What was asked of a model and what it answered: what a text or a picture means, as whole numbers
 *  of 16 bits in base64, or what it said. */
export type Recorded = { key: string; meaning?: string; said?: string };

type Asked = { input?: string[]; messages?: unknown[] };

const recorded = new Map(
  recording
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Recorded)
    .map((each) => [each.key, each]),
);

/** Answers as Workers AI does, with what its real models answered when they were asked the same.
 *  With the address of a recorder, asks it instead, which asks the real models what's new. */
export async function answerAsRecorded(
  model: string,
  input: unknown,
  recorder: string,
): Promise<unknown> {
  const { input: texts, messages } = input as Asked;
  const keys = await Promise.all((texts ?? [messages]).map((asked) => keyOf(model, asked)));
  const answers = recorder
    ? await ask(recorder, { model, input, keys })
    : keys.map((key) => recorded.get(key));
  if (answers.some((answer) => !answer)) {
    throw new Error("The models were never asked this. Record it, as the benchmark's README says.");
  }
  if (model !== meaningModel) return { choices: [{ message: { content: answers[0]?.said } }] };
  const data = answers.map((answer, index) => {
    const embedding = [...new Int16Array(fromBase64(answer?.meaning ?? "").buffer)];
    return { index, embedding };
  });
  return { data };
}

async function keyOf(model: string, asked: unknown): Promise<string> {
  return toBase64Url(await sha256(JSON.stringify([model, asked]))).slice(0, 16);
}

async function ask(recorder: string, asked: unknown): Promise<Recorded[]> {
  const response = await fetch(recorder, { method: "POST", body: JSON.stringify(asked) });
  if (!response.ok) throw new Error(await response.text());
  return response.json<Recorded[]>();
}
