import { type ImageFileKind, imageFileLimits } from "@foyer/shared";
import * as ImagePicker from "expo-image-picker";
import { FilterMode, ImageFormat, MipmapMode, type SkImage, Skia } from "react-native-skia";
import { colours } from "../design/tokens";
import type { PickedPicture } from "../sync/household-sync";
import { jpegWithin, shrinkSteps, sizesKept } from "./shrink-picture";

/** Asks for one picture with the iPad's photo picker, and shrinks it into the two JPEGs the
 *  household keeps of it, upright and with nothing but its pixels. Null when nothing was picked;
 *  throws when the picture can't be read. */
export async function pickPicture(): Promise<PickedPicture | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: false,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    shouldDownloadFromNetwork: true,
  });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;
  const image = Skia.Image.MakeFromEncoded(await Skia.Data.fromURI(asset.uri));
  if (!image) throw new Error("The picture can't be read.");
  const size = { width: image.width(), height: image.height() };
  const kept = sizesKept(size);
  const picture = await shrunk(image, kept.picture, "picture");
  const thumbnail = await shrunk(image, kept.thumbnail, "thumbnail");
  return { picture, thumbnail, ...kept.picture };
}

async function shrunk(
  image: SkImage,
  size: { width: number; height: number },
  kind: ImageFileKind,
): Promise<Uint8Array> {
  let drawn = image;
  for (const step of shrinkSteps({ width: image.width(), height: image.height() }, size)) {
    drawn = drawnAt(drawn, step);
  }
  return jpegWithin(imageFileLimits[kind].bytes, (quality) =>
    drawn.encodeToBytes(ImageFormat.JPEG, quality),
  );
}

function drawnAt(image: SkImage, { width, height }: { width: number; height: number }): SkImage {
  const surface = Skia.Surface.MakeRaster(width, height);
  if (!surface) throw new Error("The picture can't be shrunk.");
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color(colours.sticker));
  canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(0, 0, width, height),
    FilterMode.Linear,
    MipmapMode.None,
  );
  surface.flush();
  return surface.makeImageSnapshot();
}
