/** Which way up a camera held a JPEG, as the number from 1 to 8 that it noted in it, or 1 when it
 *  noted none. */
export function orientationOf(jpeg: Uint8Array): number {
  for (const { marker, from, to } of segmentsOf(jpeg)) {
    if (marker !== 0xe1 || !startsWith(jpeg, from, "Exif\0\0")) continue;
    const tiff = new DataView(jpeg.buffer, jpeg.byteOffset + from + 6, to - from - 6);
    return orientationIn(tiff);
  }
  return 1;
}

/** The size of a JPEG in pixels, or null when it isn't one. */
export function sizeOf(jpeg: Uint8Array): { width: number; height: number } | null {
  const notFrames = [0xc4, 0xc8, 0xcc];
  for (const { marker, from } of segmentsOf(jpeg)) {
    if (marker < 0xc0 || marker > 0xcf || notFrames.includes(marker)) continue;
    const [, high = 0, low = 0, wide = 0, narrow = 0] = jpeg.subarray(from, from + 5);
    return { width: (wide << 8) | narrow, height: (high << 8) | low };
  }
  return null;
}

/** A JPEG without what was noted in it, such as where it was taken: only its picture, and what its
 *  colours mean. */
export function withoutNotes(jpeg: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [jpeg.subarray(0, 2)];
  let at = 2;
  for (const { marker, start, from, to } of segmentsOf(jpeg)) {
    const isNote = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef);
    if (!isNote || startsWith(jpeg, from, "ICC_PROFILE\0")) kept.push(jpeg.subarray(start, to));
    at = to;
  }
  return Uint8Array.from(Buffer.concat([...kept, jpeg.subarray(at)]));
}

type Segment = { marker: number; start: number; from: number; to: number };

function segmentsOf(jpeg: Uint8Array): Segment[] {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return [];
  const segments: Segment[] = [];
  let start = 2;
  while (start + 4 <= jpeg.length && jpeg[start] === 0xff) {
    const [, marker = 0, high = 0, low = 0] = jpeg.subarray(start, start + 4);
    if (marker === 0xda || marker === 0xd9) break;
    const to = start + 2 + ((high << 8) | low);
    if (to < start + 4 || to > jpeg.length) break;
    segments.push({ marker, start, from: start + 4, to });
    start = to;
  }
  return segments;
}

function orientationIn(tiff: DataView): number {
  const orientation = 0x0112;
  try {
    const isLittle = tiff.getUint16(0) === 0x4949;
    const list = tiff.getUint32(4, isLittle);
    const count = tiff.getUint16(list, isLittle);
    for (let each = 0; each < count; each++) {
      const entry = list + 2 + each * 12;
      if (tiff.getUint16(entry, isLittle) !== orientation) continue;
      return tiff.getUint16(entry + 8, isLittle);
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return 1;
}

function startsWith(file: Uint8Array, at: number, text: string): boolean {
  return Array.from(text).every((letter, next) => file[at + next] === letter.charCodeAt(0));
}
