import { Failure } from "./failure.ts";
import type { Surroundings } from "./surroundings.ts";

/** A failure that Foyer answered with, and its Connect code, such as "not_found". */
export class ApiFailure extends Failure {
  readonly code: string;

  constructor(code: string, ...failure: ConstructorParameters<typeof Failure>) {
    super(...failure);
    this.code = code;
  }
}

/** The address of the Foyer that commands go to: the one in FOYER_ADDRESS, or the one the command
 *  was installed from. */
export function addressOf({ environment, installedFrom }: Surroundings): string {
  const named = environment.FOYER_ADDRESS || installedFrom;
  if (!named) {
    throw new Failure(
      "not-connected",
      "This command doesn't know where your Foyer is. Set FOYER_ADDRESS to its address, such as https://foyer.example.",
      "foyer auth login",
    );
  }
  const address = URL.canParse(named) ? new URL(named) : null;
  const isHere = address !== null && ["localhost", "127.0.0.1"].includes(address.hostname);
  if (address?.protocol !== "https:" && !(isHere && address.protocol === "http:")) {
    throw new Failure(
      "mistyped",
      `"${named}" isn't the address of a Foyer. FOYER_ADDRESS should be like https://foyer.example.`,
      "foyer auth status",
    );
  }
  return address.origin;
}

/** The key that commands carry: the one in FOYER_KEY, or the one this computer keeps for the Foyer
 *  they go to. Null without either. */
export async function keyFor(address: string, on: Surroundings): Promise<string | null> {
  if (on.environment.FOYER_KEY) return on.environment.FOYER_KEY;
  const kept = await on.kept.read();
  return kept?.address === address ? kept.key : null;
}

/** The command to run next when Foyer refuses a call, by the code it fails with. */
export type Next = Readonly<Record<string, string>>;

/** Makes a call to Foyer as the member this computer acts for. Without a key it's made all the same,
 *  since a cloud environment can add one on the way. */
export async function call<Answer>(on: Surroundings, method: string, request: object, next?: Next) {
  const address = addressOf(on);
  const key = await keyFor(address, on);
  return callWith<Answer>(on, method, request, key, next);
}

/** Makes a call to Foyer with a key, or with none, and gives its answer. */
export async function callWith<Answer>(
  on: Surroundings,
  method: string,
  request: object,
  key: string | null,
  next?: Next,
): Promise<Answer> {
  const body = JSON.stringify(request);
  return (await send(on, method, { type: "application/json", body }, key, next)) as Answer;
}

/** Makes a call to Foyer with a request that is written in Protocol Buffers already, for what JSON
 *  would make too big. What it answers is left out. */
export async function callInBinary(
  on: Surroundings,
  method: string,
  request: Uint8Array,
  next?: Next,
): Promise<void> {
  const key = await keyFor(addressOf(on), on);
  await send(on, method, { type: "application/proto", body: request }, key, next);
}

async function send(
  on: Surroundings,
  method: string,
  request: { type: "application/json" | "application/proto"; body: string | Uint8Array },
  key: string | null,
  next: Next = {},
): Promise<object | null> {
  const address = addressOf(on);
  const headers: Record<string, string> = { "Content-Type": request.type };
  if (key) headers.Authorization = `Bearer ${key}`;
  const init = { method: "POST", headers, body: request.body };
  let status: number;
  let body: Record<string, unknown> | null;
  let retryAfter: string | null;
  try {
    const answered = await on.fetch(`${address}/foyer.api.v1.${method}`, init);
    status = answered.status;
    retryAfter = answered.headers.get("Retry-After");
    if (status === 200 && request.type === "application/proto") return null;
    body = read(await answered.text());
  } catch {
    throw unreachable(address);
  }
  if (status === 200 && body) return body;
  if (typeof body?.code === "string") {
    const message = String(body.message || `Foyer answered "${body.code}" and gave no reason.`);
    throw failureFor(body.code, message, retryAfter !== null, on, next[body.code]);
  }
  if (status >= 500 || status === 429) throw unreachable(address);
  throw new Failure(
    "unexpected",
    `${address} didn't answer as Foyer does. This command may be older than it: install it again with npm install -g ${address}/cli.tgz.`,
    "foyer auth status",
  );
}

function read(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" ? (value as Record<string, unknown> | null) : null;
  } catch {
    return null;
  }
}

function unreachable(address: string): Failure {
  return new Failure(
    "unreachable",
    `Foyer can't be reached at ${address}. Check the connection, then run the command again.`,
    "foyer auth status",
  );
}

function failureFor(
  code: string,
  message: string,
  startsAgain: boolean,
  on: Surroundings,
  asked: string | undefined,
): ApiFailure {
  const next = asked ?? "foyer help";
  switch (code) {
    case "unauthenticated":
      return on.environment.FOYER_KEY
        ? new ApiFailure(
            code,
            "not-connected",
            "The key in FOYER_KEY doesn't work any more. Make another in Foyer's Settings, under Connected apps, and set FOYER_KEY to it.",
            "foyer auth status",
          )
        : new ApiFailure(
            code,
            "not-connected",
            "This computer isn't connected to Foyer.",
            "foyer auth login",
          );
    case "resource_exhausted":
      return startsAgain
        ? new ApiFailure(
            code,
            "share-used-up",
            `${message} Don't try again before then.`,
            "foyer auth status",
          )
        : new ApiFailure(code, "refused", message, asked ?? "foyer auth status");
    case "unavailable":
    case "deadline_exceeded":
      return new ApiFailure(code, "unreachable", message, "foyer auth status");
    case "internal":
    case "unknown":
    case "data_loss":
    case "unimplemented":
      return new ApiFailure(
        code,
        "unexpected",
        `Foyer couldn't answer: ${message}`,
        "foyer auth status",
      );
    case "invalid_argument":
      return new ApiFailure(code, "mistyped", message, next);
    default:
      return new ApiFailure(code, "refused", message, next);
  }
}
