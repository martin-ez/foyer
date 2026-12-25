/** An answer to a request. */
export type Answered = {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};

/** Makes a request, as `fetch` does. */
export type Fetch = (
  address: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<Answered>;

/** The key a computer keeps, and the address of the Foyer it's for. */
export type Kept = { address: string; key: string };

/** What the command uses of the computer it runs on. */
export type Surroundings = {
  /** The address of the Foyer that the command was installed from, or null when it wasn't. */
  installedFrom: string | null;
  /** The variables the command reads, unset or empty when they don't count. */
  environment: { FOYER_ADDRESS?: string | undefined; FOYER_KEY?: string | undefined };
  computerName: string;
  fetch: Fetch;
  /** Writes an answer, for people and scripts to read. */
  print(text: string): void;
  /** Writes what isn't the answer: what to do while the command waits, and why it failed. */
  note(text: string): void;
  /** Where the computer keeps its key. */
  kept: { read(): Promise<Kept | null>; write(kept: Kept): Promise<void>; forget(): Promise<void> };
  /** The text in a file, or what's piped into the command when it's called "-". */
  readText(file: string): Promise<string>;
  /** Writes a file, unless there's one by that name already, and says whether it did. */
  saveNew(file: string, bytes: Uint8Array): Promise<boolean>;
  /** Opens a page in the computer's browser, and says whether it could. */
  openInBrowser(address: string): Promise<boolean>;
  wait(seconds: number): Promise<void>;
  now(): number;
};
