import { env } from "cloudflare:workers";

const embedding = "@cf/google/embeddinggemma-2";

/** The model that reads the words in a picture. */
export const reader = "@cf/google/gemma-4-26b-a4b-it";

type Answered<Value> = { value: Value; units: number };

type Embedded = { data: { index: number; embedding: number[] }[]; usage?: { neurons?: number } };
type Chatted = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { neurons?: number };
};

/** What each text means, as 768 numbers. */
export async function meaningsOf(texts: readonly string[]): Promise<Answered<Float32Array[]>> {
  return embedded(await run<Embedded>(embedding, { input: texts, dimensions: 768 }));
}

/** What a picture shows, as 768 numbers, from its data address. */
export async function meaningOfPicture(address: string): Promise<Answered<Float32Array>> {
  const content = [{ type: "image_url", image_url: { url: address } }];
  const answer = await run<Embedded>(embedding, {
    messages: [{ role: "user", content }],
    dimensions: 768,
  });
  const { value, units } = embedded(answer);
  const [first] = value;
  if (!first) throw new Error("The model gave nothing for a picture.");
  return { value: first, units };
}

/** The words a picture holds, or none. */
export async function wordsIn(address: string): Promise<Answered<string>> {
  const content = [
    {
      type: "text",
      text: "Write out every word and number you can read in this picture, exactly as written, in reading order. Don't describe or translate anything. If there are no words, answer with only: NONE",
    },
    { type: "image_url", image_url: { url: address } },
  ];
  const answer = await run<Chatted>(reader, {
    messages: [{ role: "user", content }],
    max_tokens: 800,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  const said = (answer.choices?.[0]?.message?.content ?? "").trim();
  return {
    value: /^none\.?$/i.test(said) ? "" : said,
    units: answer.usage?.neurons ?? 0,
  };
}

function embedded({ data, usage }: Embedded): Answered<Float32Array[]> {
  const value = [...data]
    .sort((one, other) => one.index - other.index)
    .map((each) => Float32Array.from(each.embedding));
  return { value, units: usage?.neurons ?? 0 };
}

async function run<Answer>(model: string, input: unknown): Promise<Answer> {
  const { AI, TRIAL_MODEL_URL } = env as unknown as {
    AI?: { run(model: string, input: unknown): Promise<unknown> };
    TRIAL_MODEL_URL?: string;
  };
  if (AI) return (await AI.run(model, input)) as Answer;
  const answer = await fetch(TRIAL_MODEL_URL ?? "http://localhost:9911", {
    method: "POST",
    body: JSON.stringify({ model, input }),
  });
  if (!answer.ok) throw new Error(`The model answered ${answer.status}: ${await answer.text()}`);
  return ((await answer.json()) as { result: Answer }).result;
}
