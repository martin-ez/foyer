/** A file the backend takes for a JPEG of a size, `bytes` long, with random contents. */
export function jpegOf(width: number, height: number, bytes = 64): Uint8Array {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const frame = [0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff];
  const file = new Uint8Array(Math.max(bytes, head.length + frame.length + 2));
  for (let start = 0; start < file.length; start += 65_536) {
    crypto.getRandomValues(file.subarray(start, start + 65_536));
  }
  file.set([...head, ...frame]);
  file.set([0xff, 0xd9], file.length - 2);
  return file;
}
