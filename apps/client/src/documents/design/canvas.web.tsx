import type { Ref } from "react";
import type { Picture } from "./watercolour";

/** What shows a picture made pixel by pixel. */
export type Canvas = HTMLCanvasElement;

/** A picture that's ready to be shown. */
export type Ready = HTMLCanvasElement;

/** Shows nothing until it's given a picture, which it stretches over all the room it's in. */
export function PictureCanvas({ ref }: { ref: Ref<Canvas> }) {
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%" }} />;
}

/** Makes a picture ready to be shown on any canvas. */
export function readyToShow({ width, height, data }: Picture): Ready {
  const ready = document.createElement("canvas");
  ready.width = width;
  ready.height = height;
  const pixels = new ImageData(new Uint8ClampedArray(data), width, height);
  ready.getContext("2d")?.putImageData(pixels, 0, 0);
  return ready;
}

/** Shows a picture on a canvas, in place of what it showed. */
export function show(canvas: Canvas, picture: Ready): void {
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
}

/** Lets go of a picture that nothing will be shown again from, as a browser does by itself. */
export function letGo(_picture: Ready): void {}
