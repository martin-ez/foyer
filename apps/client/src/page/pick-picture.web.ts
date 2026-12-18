import { type ImageFileKind, imageFileLimits } from "@foyer/shared";
import { colours } from "../design/tokens";
import type { PickedPicture } from "../sync/household-sync";
import { jpegWithin, sizesKept } from "./shrink-picture";

/** Asks for one picture with the browser's file dialog, and shrinks it into the two JPEGs the
 *  household keeps of it, upright and with nothing but its pixels. Null when nothing was picked;
 *  throws when the picture can't be read. */
export function pickPicture(): Promise<PickedPicture | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("cancel", () => resolve(null));
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) shrinkPicked(file).then(resolve, reject);
      else resolve(null);
    });
    input.click();
  });
}

async function shrinkPicked(file: Blob): Promise<PickedPicture> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const kept = sizesKept({ width: bitmap.width, height: bitmap.height });
    const picture = await shrunk(bitmap, kept.picture, "picture");
    const thumbnail = await shrunk(bitmap, kept.thumbnail, "thumbnail");
    return { picture, thumbnail, ...kept.picture };
  } finally {
    bitmap.close();
  }
}

async function shrunk(
  bitmap: ImageBitmap,
  { width, height }: { width: number; height: number },
  kind: ImageFileKind,
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The picture can't be shrunk.");
  context.fillStyle = colours.sticker;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  return jpegWithin(imageFileLimits[kind].bytes, async (quality) => {
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", quality / 100),
    );
    if (!blob) throw new Error("The picture can't be shrunk.");
    return new Uint8Array(await blob.arrayBuffer());
  });
}
