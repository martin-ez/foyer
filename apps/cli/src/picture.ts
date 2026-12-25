import { callInBinary, type Next } from "./api.ts";
import { tryAgain } from "./changing.ts";
import { Failure } from "./failure.ts";
import { newId } from "./new-id.ts";
import type { JpegMade, Surroundings } from "./surroundings.ts";

const large = { longest: 1920, bytes: 1_500_000 };
const small = { longest: 512, bytes: 150_000 };

const qualities = [0.85, 0.75, 0.6, 0.45, 0.3];

/** Sends a picture in a file to Foyer, made small enough to keep, and gives the id to add it with. */
export async function sendPicture(on: Surroundings, file: string, next: Next): Promise<string> {
  const given = await fileIn(on, file);
  const picture = await smallEnough(on, given, large);
  const thumbnail = await smallEnough(on, picture, small);
  const id = newId(on.now());
  const upload = inFields(new TextEncoder().encode(id), picture, thumbnail);
  await tryAgain(on, () => callInBinary(on, "LineService/UploadPicture", upload, next));
  return id;
}

/** What's in a file that a command was given. Fails with why it can't be read. */
export async function fileIn(on: Surroundings, file: string): Promise<Uint8Array> {
  try {
    return await on.readFile(file);
  } catch (error) {
    const why = error instanceof Error ? error.message : error;
    throw new Failure("refused", `${file} couldn't be read: ${why}`, "foyer line add --help");
  }
}

async function smallEnough(
  on: Surroundings,
  picture: Uint8Array,
  { longest, bytes }: Pick<JpegMade, "longest"> & { bytes: number },
): Promise<Uint8Array> {
  for (const quality of qualities) {
    const made = await on.asJpeg(picture, { longest, quality });
    if (made.length <= bytes) return made;
  }
  throw new Failure(
    "refused",
    "The picture couldn't be made small enough to keep.",
    "foyer line add --help",
  );
}

function inFields(...fields: Uint8Array[]): Uint8Array {
  const parts = fields.flatMap((field, at) => [
    Uint8Array.of(((at + 1) << 3) | 2, ...lengthOf(field)),
    field,
  ]);
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

function lengthOf({ length }: Uint8Array): number[] {
  const bytes = [];
  let left = length;
  while (left > 0x7f) {
    bytes.push((left & 0x7f) | 0x80);
    left >>>= 7;
  }
  return [...bytes, left];
}
