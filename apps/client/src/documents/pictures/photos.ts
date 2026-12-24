/** A picture someone picked, as the household keeps it: its two files, and its size in pixels. */
export type Photo = {
  picture: Uint8Array;
  thumbnail: Uint8Array;
  width: number;
  height: number;
};

/** A file someone picked, or dropped or pasted on a page, as their device gives it. */
export type PickedFile = { readonly name: string };

/** The JPEG qualities a device tries, best first, until a picture is small enough to keep. */
export const qualities = [0.85, 0.75, 0.6, 0.45, 0.3];

/** Where a device gets pictures from, and how it shows those that are only on it. */
export type Photos = {
  /** Lets someone pick pictures, and gives the files they picked, or none. */
  pick: () => Promise<PickedFile[]>;
  /** Makes a file a picture the household keeps, or gives null when it isn't one or it's too
   *  big. */
  prepare(file: PickedFile): Promise<Photo | null>;
  /** The address a picture's file shows from, until `hide` is called with it. */
  show: (file: Uint8Array) => string;
  hide: (address: string) => void;
};
