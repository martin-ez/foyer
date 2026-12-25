/** An id for something new, such as an action: a UUID version 7, of a moment in milliseconds. */
export function newId(now: number): string {
  const random = crypto.getRandomValues(new Uint8Array(10));
  const [version = 0, , variant = 0] = random;
  random[0] = (version & 0x0f) | 0x70;
  random[2] = (variant & 0x3f) | 0x80;
  const hex = Array.from(random, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const time = now.toString(16).padStart(12, "0");
  return [time.slice(0, 8), time.slice(8), hex.slice(0, 4), hex.slice(4, 8), hex.slice(8)].join(
    "-",
  );
}
