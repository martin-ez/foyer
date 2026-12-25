import { toBase64 } from "./backups";

/** Stands in for Workers AI, so agents, web checks and tests search by meaning without it. Words it
 *  has listed as alike mean the same to it, and any other word only itself. */
export class FakeModels {
  /** Words that mean the same, each list one meaning. Accents and capitals make no difference. */
  readonly alike: string[][] = [
    ["cat", "cats", "gato", "kitten"],
    ["boiler", "heating", "caldera"],
    ["bin", "bins", "rubbish", "basura"],
    ["holiday", "holidays", "trip", "vacaciones"],
    ["doctor", "medico", "appointment"],
  ];
  readonly #pictures = new Map<string, string>();
  readonly #written = new Map<string, string>();

  /** Has it see something in a picture, by the bytes of either of its files. */
  show(jpeg: Uint8Array, seen: string): void {
    this.#pictures.set(toBase64(jpeg), seen);
  }

  /** Has it read words in a picture, by the bytes of its file. It reads none in any other. */
  write(jpeg: Uint8Array, words: string): void {
    this.#written.set(toBase64(jpeg), words);
  }

  /** Answers as Workers AI does, for each of the models search uses. */
  async run(_model: string, input: unknown): Promise<unknown> {
    const { input: texts, messages } = input as Input;
    if (texts) return this.#meanings(texts);
    const content = messages?.[0]?.content ?? "";
    if (typeof content === "string") return saying(this.#pickFrom(content));
    const jpeg = jpegIn(content);
    if (asksForWords(content)) return saying(this.#written.get(jpeg) ?? "NONE");
    const seen = this.#pictures.get(jpeg) ?? "A picture";
    return content.length > 1 ? saying(seen) : this.#meanings([seen]);
  }

  #meanings(texts: readonly string[]): unknown {
    const data = texts.map((text, index) => {
      const embedding = Array.from({ length: 768 }, () => 0);
      for (const place of this.#meant(text)) embedding[place] = 1;
      return { index, embedding };
    });
    return { data, usage: { neurons: 0.01 * texts.length } };
  }

  #pickFrom(asking: string): string {
    const typed = this.#meant(/typed: "(.*)"/.exec(asking)?.[1] ?? "");
    const things = [...asking.matchAll(/^(\d+)\. (.*)$/gm)].map(([, number = "", said = ""]) => ({
      number,
      shared: [...this.#meant(said)].filter((meaning) => typed.has(meaning)).length,
    }));
    const picked = things
      .filter(({ shared }) => shared > 0)
      .sort((one, other) => other.shared - one.shared)
      .slice(0, 4);
    return picked.map(({ number }) => number).join(", ") || "NONE";
  }

  #meant(text: string): Set<number> {
    const said = text.replace(/^title: none|^title:|\| text:|^task: search result \| query:/g, "");
    const words = (fold(said).match(/[a-z0-9]{3,}/g) ?? []).filter((word) => !little.has(word));
    return new Set(words.map((word) => placeOf(this.#meaningOf(word))));
  }

  #meaningOf(word: string): string {
    return this.alike.find((words) => words.includes(word))?.[0] ?? word;
  }
}

const little = new Set(["and", "for", "picture", "the", "with"]);

/** The stand-in every household on this backend asks. */
export const fakeModels = new FakeModels();

type Content = { text?: string; image_url?: { url: string } };

type Input = { input?: string[]; messages?: { content: string | Content[] }[] };

/** Whether what a model is asked about a picture is the words in it. */
export function asksForWords(content: readonly Content[]): boolean {
  return content.some(({ text }) => text?.includes("text to read"));
}

function jpegIn(content: readonly Content[]): string {
  const url = content.find(({ image_url }) => image_url)?.image_url?.url ?? "";
  return url.split(",")[1] ?? "";
}

function saying(content: string): unknown {
  return { choices: [{ message: { content } }], usage: { neurons: 5 } };
}

function fold(words: string): string {
  return words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function placeOf(word: string): number {
  let code = 7;
  for (const letter of word) code = (code * 31 + letter.charCodeAt(0)) % 1_000_003;
  return code % 768;
}
