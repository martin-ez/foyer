import { base64Encode } from "@bufbuild/protobuf/wire";
import { pictureFilesProblem, pictureLimits } from "@foyer/shared";
import { makePicture, type PickedPhoto, pickPhotos } from "../../modules/documents";
import { coloursIn } from "../design/colours";
import { followNetwork, isOnNetwork } from "../frame/network";
import { type Photos, qualities } from "./photos";

const longestOffline = 8000;

/** The pictures of an iPad: what its own picker gives, made upright, small enough to keep, and with
 *  nothing in them but their pixels. */
export const devicePhotos: Photos = {
  comingWords: "Getting it from iCloud…",
  pick: pickPhotos,
  prepare: async ({ key }: PickedPhoto) => {
    const behind = coloursIn(false).card;
    const making = makePicture(key, { ...pictureLimits, qualities, behind });
    const made = await unlessOffline(making);
    if (made === "inCloud") return made;
    return made && !pictureFilesProblem(made) ? made : null;
  },
  show: (file) => `data:image/jpeg;base64,${base64Encode(file)}`,
  hide: () => {},
};

function unlessOffline<Made>(making: Promise<Made>): Promise<Made | "inCloud"> {
  return new Promise((resolve, reject) => {
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const look = (isOnline: boolean) => {
      clearTimeout(waiting);
      if (!isOnline) waiting = setTimeout(() => resolve("inCloud"), longestOffline);
    };
    const leave = followNetwork(look);
    look(isOnNetwork());
    making.then(resolve, reject).finally(() => {
      clearTimeout(waiting);
      leave();
    });
  });
}
