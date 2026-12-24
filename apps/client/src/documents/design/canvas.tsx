import { type Ref, useImperativeHandle, useState } from "react";
import { StyleSheet } from "react-native";
import { forgetPicture, keepPicture, PictureView } from "../../../modules/documents";
import type { Picture } from "./watercolour";

/** What shows a picture made pixel by pixel. */
export type Canvas = { show: (picture: Ready) => void };

/** A picture that's ready to be shown, by the key iPadOS keeps it under. */
export type Ready = string;

let made = 0;

/** Shows nothing until it's given a picture, which it stretches over all the room it's in. */
export function PictureCanvas({ ref }: { ref: Ref<Canvas> }) {
  const [picture, setPicture] = useState<Ready | null>(null);
  useImperativeHandle(ref, () => ({ show: setPicture }), []);
  return <PictureView picture={picture} style={StyleSheet.absoluteFill} />;
}

/** Makes a picture ready to be shown on any canvas. */
export function readyToShow({ width, height, data }: Picture): Ready {
  made += 1;
  const key = String(made);
  keepPicture(key, width, height, new Uint8Array(data));
  return key;
}

/** Shows a picture on a canvas, in place of what it showed. */
export function show(canvas: Canvas, picture: Ready): void {
  canvas.show(picture);
}

/** Lets go of a picture that nothing will be shown again from. What shows it goes on doing so. */
export function letGo(picture: Ready): void {
  forgetPicture(picture);
}
