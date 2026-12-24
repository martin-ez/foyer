import { type About, type Asked, readArguments } from "./arguments.ts";
import { exitCodes, Failure } from "./failure.ts";
import { allHelp, commandHelp, firstScreen, helpAsData, rootHelp, topicHelp } from "./help.ts";
import type { Surroundings } from "./surroundings.ts";

/** Does what someone typed after `foyer`, and gives the command's exit code. The answer is printed,
 *  and what isn't the answer is noted. */
export async function run(typed: readonly string[], on: Surroundings): Promise<number> {
  try {
    on.print(await answerTo(readArguments(typed), on));
    return 0;
  } catch (error) {
    const failure = error instanceof Failure ? error : unexpected(error);
    const { kind, message, next } = failure;
    on.note(
      typed.includes("--json")
        ? inJson({ error: kind, message, next })
        : `foyer: ${message}\nRun next: ${next}`,
    );
    return exitCodes[kind];
  }
}

async function answerTo(asked: Asked, on: Surroundings): Promise<string> {
  switch (asked.is) {
    case "command": {
      const { json, text } = await asked.found.command.run(asked.given, on);
      return asked.json ? inJson(json) : text;
    }
    case "all-help":
      return asked.json ? inJson(helpAsData(null)) : allHelp();
    case "help":
      return asked.json ? inJson(helpAsData(asked.about)) : helpOn(asked.about);
  }
}

function helpOn(about: About): string {
  if (about === null) return firstScreen();
  if ("path" in about) return commandHelp(about);
  return "commands" in about ? rootHelp(about) : topicHelp(about);
}

function inJson(value: object): string {
  return JSON.stringify(value, null, 2);
}

function unexpected(error: unknown): Failure {
  const message = error instanceof Error ? error.message : String(error);
  return new Failure("unexpected", `Something went wrong: ${message}`, "foyer help");
}
