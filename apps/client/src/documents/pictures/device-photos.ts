import { base64Encode } from "@bufbuild/protobuf/wire";
import { pictureFilesProblem, pictureLimits } from "@foyer/shared/documents";
import { makePicture, type PickedPhoto, pickPhotos } from "../../../modules/documents";
import { coloursIn } from "../design/colours";
import { type Photos, qualities } from "./photos";

/** The pictures of an iPad: what its own picker gives, made upright, small enough to keep, and with
 *  nothing in them but their pixels. */
export const devicePhotos: Photos = {
  pick: pickPhotos,
  prepare: async ({ key }: PickedPhoto) => {
    const behind = coloursIn(false).card;
    const made = await makePicture(key, { ...pictureLimits, qualities, behind });
    return made && !pictureFilesProblem(made) ? made : null;
  },
  show: (file) => `data:image/jpeg;base64,${base64Encode(file)}`,
  hide: () => {},
};
