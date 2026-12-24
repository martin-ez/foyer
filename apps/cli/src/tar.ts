const blockSize = 512;

const madeAt = Date.UTC(1985, 9, 26, 8, 15) / 1000;

/** One file of a tar archive: its header and its content. A path has at most 100 bytes of ASCII. */
export function tarEntry(path: string, content: Uint8Array): Uint8Array {
  const entry = new Uint8Array(blockSize + Math.ceil(content.length / blockSize) * blockSize);
  const write = (at: number, text: string) => entry.set(new TextEncoder().encode(text), at);
  const writeNumber = (at: number, size: number, value: number) =>
    write(at, value.toString(8).padStart(size - 1, "0"));
  write(0, path);
  writeNumber(100, 8, 0o644);
  writeNumber(108, 8, 0);
  writeNumber(116, 8, 0);
  writeNumber(124, 12, content.length);
  writeNumber(136, 12, madeAt);
  write(148, " ".repeat(8));
  write(156, "0");
  write(257, "ustar\0" + "00");
  const checksum = entry.reduce((sum, byte) => sum + byte, 0);
  write(148, `${checksum.toString(8).padStart(6, "0")}\0 `);
  entry.set(content, blockSize);
  return entry;
}

/** What ends a tar archive, after its last file. */
export const tarEnd = new Uint8Array(2 * blockSize);
