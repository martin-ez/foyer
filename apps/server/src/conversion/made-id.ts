import { sha256 } from "../secrets";

/** An id for something the conversion makes from what today's store has, such as a drawing from a
 *  page: a UUID version 7 that starts with a time, in milliseconds since 1970, and is the same
 *  every time it's made from the same words. */
export async function madeId(from: string, at: number): Promise<string> {
  const hash = await sha256(from);
  const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const time = Math.max(0, Math.floor(at)).toString(16).padStart(12, "0");
  const variant = "89ab".charAt((hash[31] ?? 0) % 4);
  return [
    time.slice(0, 8),
    time.slice(8),
    `7${hex.slice(0, 3)}`,
    variant + hex.slice(3, 6),
    hex.slice(6, 18),
  ].join("-");
}
