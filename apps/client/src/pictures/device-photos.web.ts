import { pictureFilesProblem, pictureLimits } from "@foyer/shared";
import { coloursIn } from "../design/colours";
import { type Photos, qualities } from "./photos";

const type = "image/jpeg";

let asking: HTMLInputElement | null = null;

/** The pictures of a browser: what its own dialog picks, made upright, small enough to keep, and
 *  with nothing in them but their pixels. */
export const devicePhotos: Photos = {
  comingWords: "Getting it ready…",
  pick: () =>
    new Promise((resolve) => {
      const input = document.createElement("input");
      asking = input;
      const answer = () => {
        if (asking === input) asking = null;
        resolve([...(input.files ?? [])]);
      };
      Object.assign(input, { type: "file", accept: "image/*", multiple: true });
      input.addEventListener("change", answer);
      input.addEventListener("cancel", answer);
      input.click();
    }),
  prepare: async (file: File) => {
    const options = { imageOrientation: "from-image" } as const;
    const bitmap = await createImageBitmap(file, options).catch(() => null);
    if (!bitmap) return null;
    const large = drawn(bitmap, pictureLimits.picture.side);
    bitmap.close();
    const small = drawn(large, pictureLimits.thumbnail.side);
    const picture = await jpegOf(large, pictureLimits.picture.bytes);
    const thumbnail = await jpegOf(small, pictureLimits.thumbnail.bytes);
    if (!picture || !thumbnail || pictureFilesProblem({ picture, thumbnail })) return null;
    return { picture, thumbnail, width: large.width, height: large.height };
  },
  show: (file) => URL.createObjectURL(new Blob([file as BlobPart], { type })),
  hide: (address) => URL.revokeObjectURL(address),
};

function drawn(from: ImageBitmap | HTMLCanvasElement, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(from.width, from.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(from.width * scale));
  canvas.height = Math.max(1, Math.round(from.height * scale));
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = coloursIn(false).card;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(from, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

async function jpegOf(canvas: HTMLCanvasElement, bytes: number): Promise<Uint8Array | null> {
  for (const quality of qualities) {
    const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    if (file?.type !== type) return null;
    if (file.size <= bytes) return new Uint8Array(await file.arrayBuffer());
  }
  return null;
}
