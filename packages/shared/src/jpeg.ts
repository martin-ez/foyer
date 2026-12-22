/** Whether a thumbnail has its picture's shape, to within the rounding of shrinking it. */
export function isSameShape(
  picture: { width: number; height: number },
  thumbnail: { width: number; height: number },
): boolean {
  const off = Math.abs(thumbnail.width * picture.height - thumbnail.height * picture.width);
  return off <= (picture.width + picture.height) / 2;
}

/** The size of a JPEG file, in pixels, read from its frame's header, or null when it isn't a
 *  JPEG. It reads only the segments' headers, not the picture. */
export function jpegSize(file: Uint8Array): { width: number; height: number } | null {
  if (file.length < 4 || file[0] !== 0xff || file[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= file.length) {
    if (file[at] !== 0xff) return null;
    const marker = file[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const length = ((file[at + 2] ?? 0) << 8) | (file[at + 3] ?? 0);
    if (length < 2) return null;
    if (startsFrame(marker)) {
      if (at + 9 > file.length) return null;
      const height = ((file[at + 5] ?? 0) << 8) | (file[at + 6] ?? 0);
      const width = ((file[at + 7] ?? 0) << 8) | (file[at + 8] ?? 0);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    at += 2 + length;
  }
  return null;
}

function startsFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}
