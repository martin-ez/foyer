import { env } from "cloudflare:workers";
import { toBase64 } from "../backups";
import { fakeModels } from "../fake-models";
import { isLocalBackend } from "../local";

/** The model that says what words and pictures mean, in numbers. Those of two models can't be
 *  compared. */
export const meaningModel = "@cf/google/embeddinggemma-2";

/** The model that says what a picture shows, and picks what someone is looking for. */
export const pickingModel = "@cf/google/gemma-4-26b-a4b-it";

/** That the free amount of Workers AI is used up. */
export class Refused extends Error {}

/** That a model can't read what it was sent, however often it's asked. */
export class Unreadable extends Error {}

type Meant = { data: { index: number; embedding: number[] }[]; usage?: Usage };
type Said = { choices?: { message?: { content?: string | null } }[]; usage?: Usage };
type Usage = { neurons?: number };

const refusals = ["4006", "3036"];
const unreadable = ["5004", "3006"];

/** Asks the models on Workers AI, or their stand-in on a local backend and in tests. Tells `count`
 *  how many of the free units each answer took. */
export class Models {
  readonly #count: (units: number) => void;

  constructor(count: (units: number) => void) {
    this.#count = count;
  }

  /** What texts from documents mean, each with the title it's under, or an empty one. */
  meaningsOf(texts: readonly { title: string; words: string }[]): Promise<Float32Array[]> {
    return this.#meanings(
      texts.map(({ title, words }) => `title: ${title.trim() || "none"} | text: ${words}`),
    );
  }

  /** What searches mean, comparable with what texts and pictures do. */
  meaningsOfSearches(searches: readonly string[]): Promise<Float32Array[]> {
    return this.#meanings(searches.map((typed) => `task: search result | query: ${typed}`));
  }

  /** What a picture means, from a JPEG of it. */
  async meaningOfPicture(jpeg: Uint8Array): Promise<Float32Array> {
    const messages = [{ role: "user", content: [imageOf(jpeg)] }];
    const [meaning] = await this.#meant({ messages });
    if (!meaning) throw new Error("The model gave no meaning for a picture.");
    return meaning;
  }

  /** What a picture shows, in a sentence, from a JPEG of it. */
  async describe(jpeg: Uint8Array): Promise<string> {
    return this.#say([{ type: "text", text: describing }, imageOf(jpeg)], 60);
  }

  /** The words in a picture, from a JPEG of it, with a line break between its lines, or none. */
  async read(jpeg: Uint8Array): Promise<string> {
    const said = await this.#say([{ type: "text", text: reading }, imageOf(jpeg)], 1_500);
    if (/^\W*none\W*$/i.test(said)) return "";
    const lines = said.split("\n").map((line) => line.trim().replace(/\s+/g, " "));
    return lines.filter((line) => line !== "").join("\n");
  }

  /** The places, from 0, of the things in a list that are what someone looks for, best first. */
  async pick(typed: string, things: readonly string[]): Promise<number[]> {
    const list = things.map((thing, index) => `${index + 1}. ${thing}`).join("\n");
    const said = await this.#say(askingToPick(typed, list), 40);
    const places = (said.match(/\d+/g) ?? []).map((number) => Number(number) - 1);
    return [...new Set(places)].filter((place) => place >= 0 && place < things.length);
  }

  async #meanings(input: string[]): Promise<Float32Array[]> {
    const meanings = await this.#meant({ input: input.map((text) => text.toWellFormed()) });
    if (meanings.length !== input.length) throw new Error("The model left out some meanings.");
    return meanings;
  }

  async #meant(input: Record<string, unknown>): Promise<Float32Array[]> {
    const { data } = await this.#run<Meant>(meaningModel, { ...input, dimensions });
    return [...data]
      .sort((one, other) => one.index - other.index)
      .map(({ embedding }) => ofLengthOne(Float32Array.from(embedding)));
  }

  async #say(content: unknown, most: number): Promise<string> {
    const { choices } = await this.#run<Said>(pickingModel, {
      messages: [{ role: "user", content }],
      max_tokens: most,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    });
    return (choices?.[0]?.message?.content ?? "").trim();
  }

  async #run<Answer extends { usage?: Usage }>(model: string, input: unknown): Promise<Answer> {
    const models = isLocalBackend() ? fakeModels : (env.AI as unknown as Runs);
    let answer: Answer;
    try {
      answer = (await models.run(model, input)) as Answer;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      const code = /^\d+/.exec(why)?.[0] ?? "";
      if (refusals.includes(code)) throw new Refused(why);
      if (unreadable.includes(code)) throw new Unreadable(why);
      throw error;
    }
    this.#count(answer.usage?.neurons ?? 0);
    return answer;
  }
}

type Runs = { run(model: string, input: unknown): Promise<unknown> };

const dimensions = 768;

const describing =
  "Say in one short sentence, of at most 15 words, what this picture from a family's planner shows. Name the main things in it.";

const reading =
  "Copy all the text you can read in this picture, exactly as written, line by line. Don't translate, describe or add anything. If there is no text to read, answer NONE.";

function askingToPick(typed: string, list: string): string {
  return `A family searches its own planner of tasks and notes, in English and Spanish. Someone typed: "${typed}"

${list}

Is any of these what they are looking for? They may misspell, use the other language, or use another word for it, and a picture counts by what it shows. Give the one or two that are it, best first, then at most two more that are plainly about the same thing. If you are not sure that any is it, answer NONE.
Answer with only the numbers, separated by commas, or NONE.`;
}

function imageOf(jpeg: Uint8Array) {
  return { type: "image_url", image_url: { url: `data:image/jpeg;base64,${toBase64(jpeg)}` } };
}

function ofLengthOne(meaning: Float32Array): Float32Array {
  const length = Math.hypot(...meaning);
  return length > 0 ? meaning.map((value) => value / length) : meaning;
}
