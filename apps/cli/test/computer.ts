import { run } from "../src/run.ts";
import type { Fetch, Kept, Surroundings } from "../src/surroundings.ts";

/** A made-up computer that the command runs on, which remembers what the command wrote. */
export class Computer {
  /** What the command printed as its answer. */
  printed = "";
  /** All that the command wrote, in order. */
  written = "";
  kept: Kept | null = null;
  readonly opened: string[] = [];
  /** The files the command saved, by name. */
  readonly saved = new Map<string, Uint8Array>();
  /** The files that are on it, by name, with their text or what else is in them. */
  readonly files = new Map<string, string | Uint8Array>();
  readonly surroundings: Surroundings;

  /** Its browser opens pages unless `hasBrowser` says otherwise. */
  constructor(options: {
    installedFrom?: string | null;
    environment?: Surroundings["environment"];
    fetch?: Fetch;
    hasBrowser?: boolean;
    asJpeg?: Surroundings["asJpeg"];
    wait?: (seconds: number) => Promise<void>;
  }) {
    const { hasBrowser = true } = options;
    this.surroundings = {
      installedFrom: options.installedFrom ?? null,
      environment: options.environment ?? {},
      computerName: "Sam's laptop",
      fetch:
        options.fetch ??
        (() => {
          throw new Error("Nothing should be asked for");
        }),
      print: (text) => {
        this.printed += `${text}\n`;
        this.written += `${text}\n`;
      },
      note: (text) => {
        this.written += `${text}\n`;
      },
      kept: {
        read: async () => this.kept,
        write: async (kept) => {
          this.kept = kept;
        },
        forget: async () => {
          this.kept = null;
        },
      },
      readFile: async (file) => {
        const held = this.files.get(file);
        if (held === undefined) throw new Error("no such file");
        return typeof held === "string" ? new TextEncoder().encode(held) : held;
      },
      asJpeg: options.asJpeg ?? (async (picture) => picture),
      saveNew: async (file, bytes) => {
        if (this.saved.has(file)) return false;
        this.saved.set(file, bytes);
        return true;
      },
      openInBrowser: async (address) => {
        if (hasBrowser) this.opened.push(address);
        return hasBrowser;
      },
      wait: options.wait ?? (async () => {}),
      now: Date.now,
    };
  }

  /** Runs a command line, such as `foyer auth status`, and gives its exit code and what it wrote. */
  async run(line: string): Promise<{ code: number; printed: string; written: string }> {
    this.printed = "";
    this.written = "";
    const [, ...typed] = Array.from(
      line.matchAll(/"([^"]*)"|(\S+)/g),
      ([, quoted, bare]) => quoted ?? bare ?? "",
    );
    const code = await run(typed, this.surroundings);
    return { code, printed: this.printed, written: this.written };
  }
}
