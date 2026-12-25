/** An answer to a request. */
export type Answered = {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};

/** Makes a request, as `fetch` does. */
export type Fetch = (
  address: string,
  init: { method: string; headers: Record<string, string>; body: string | Uint8Array },
) => Promise<Answered>;

/** The key a computer keeps, and the address of the Foyer it's for. */
export type Kept = { address: string; key: string };

/** How to make a JPEG: with how many pixels at most on its longest side, never more than the picture
 *  has, and its quality, from 0 to 1. */
export type JpegMade = { longest: number; quality: number };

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
  /** What's in a file, or what's piped into the command when it's called "-". */
  readFile(file: string): Promise<Uint8Array>;
  /** Makes a picture an upright JPEG on white, without what its camera noted in it. Fails with a
   *  `Failure` when the computer can't. */
  asJpeg(picture: Uint8Array, made: JpegMade): Promise<Uint8Array>;
  /** Writes a file, unless there's one by that name already, and says whether it did. */
  saveNew(file: string, bytes: Uint8Array): Promise<boolean>;
  /** Opens a page in the computer's browser, and says whether it could. */
  openInBrowser(address: string): Promise<boolean>;
  wait(seconds: number): Promise<void>;
  now(): number;
};
