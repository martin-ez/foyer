import { readArguments } from "./arguments.ts";
import type { CommandKind } from "./command.ts";
import { everyCommand } from "./roots.ts";
import { run } from "./run.ts";
import type { Fetch } from "./surroundings.ts";
import { topics } from "./topics.ts";

/** A tool that runs commands for an AI that has no computer to run them on. */
export type Tool = {
  name: "look" | "change" | "help";
  title: string;
  /** What it does, for the AI that chooses between them. */
  description: string;
  /** Whether it takes a long text besides its words. */
  takesText: boolean;
};

/** What a tool is given: the words that would come after `foyer`, and a long text to write. */
export type ToolInput = { words: readonly string[]; text?: string | undefined };

/** Where the tools find Foyer, and as whom: its address, the key to carry, and how to ask it. */
export type ToolSurroundings = {
  address: string;
  key: string;
  fetch: Fetch;
  wait(seconds: number): Promise<void>;
};

/** Every tool, in the order an AI should think of them. */
export const tools: readonly Tool[] = [
  {
    name: "look",
    title: "Look in Foyer",
    description: `Runs one command that only reads, and never changes anything. These are the commands, to give without "foyer":

${listOf("look")}`,
    takesText: false,
  },
  {
    name: "change",
    title: "Change something in Foyer",
    description: `Runs one command that changes something, which the others in the household can see. Read the command's help first, with the tool help. These are the commands, to give without "foyer":

${listOf("change")}

To write a long text, such as a whole document, put it in text and give --file - in the words. Files and pictures can't be sent from here.`,
    takesText: true,
  },
  {
    name: "help",
    title: "Read how Foyer works",
    description: `Gives a command's help, with its options, examples and what can be refused, such as ["item", "add"], or what a kind of thing is for, such as ["budget"]. It also has guides: ${topics.map(({ name }) => name).join(", ")}. Without any words, it says where to start.`,
    takesText: false,
  },
];

/** What an AI should know before it uses the tools, with the guide for agents. */
export const aboutTools = `Foyer is a household's planner for tasks, calendar and notes. These tools do in it what the person who connected you can do in the app, as them.

They run the commands of Foyer's command line. Where its help says foyer calendar today, use the tool look with the words ["calendar", "today"].

${topics.find(({ name }) => name === "agents")?.text}`;

/** Runs what a tool is asked to, and gives what the command wrote and whether it failed. */
export async function useTool(
  name: Tool["name"],
  { words, text = "" }: ToolInput,
  from: ToolSurroundings,
): Promise<{ written: string; failed: boolean }> {
  const typed = words[0] === "foyer" ? words.slice(1) : words;
  if (name === "help") {
    return written(["help", ...typed.filter((word) => word !== "--help" && word !== "help")]);
  }
  const problem = problemWith(name, typed);
  return problem === null ? written(typed) : { written: problem, failed: true };

  async function written(command: readonly string[]) {
    const parts: string[] = [];
    const write = (part: string) => void parts.push(part);
    const code = await run(command, {
      installedFrom: from.address,
      environment: { FOYER_KEY: from.key },
      computerName: "",
      fetch: from.fetch,
      print: write,
      note: write,
      kept: { read: async () => null, write: noComputer, forget: noComputer },
      readFile: async (file) => {
        if (file === "-") return new TextEncoder().encode(text);
        throw new Error("there are no files here. Put what to write in text, and give --file -.");
      },
      asJpeg: noComputer,
      saveNew: noComputer,
      openInBrowser: async () => false,
      wait: from.wait,
      now: Date.now,
    });
    return { written: parts.join("\n"), failed: code !== 0 };
  }
}

function listOf(kind: CommandKind): string {
  return everyCommand()
    .filter(({ command }) => command.kind === kind)
    .map(({ path, command }) => `- ${path}: ${command.does}`)
    .join("\n");
}

function problemWith(name: "look" | "change", typed: readonly string[]): string | null {
  const kind = kindOf(typed);
  if (kind === "computer") {
    return "That command works only on a computer that has foyer installed, so it can't be run here.";
  }
  return name === "look" && kind === "change"
    ? "That command changes something. Run it with the tool change."
    : null;
}

function kindOf(typed: readonly string[]): CommandKind | null {
  try {
    const asked = readArguments(typed);
    return asked.is === "command" ? asked.found.command.kind : null;
  } catch {
    return null;
  }
}

function noComputer(): never {
  throw new Error("There's no computer here to do that on.");
}
