/** A picture someone picked, as the household keeps it: its two files, and its size in pixels. */
export type Photo = {
  picture: Uint8Array;
  thumbnail: Uint8Array;
  width: number;
  height: number;
};

/** Where a device gets pictures from, and how it shows those that are only on it. */
export type Photos = {
  /** Lets someone pick pictures, and gives the files they picked, or none. */
  pick: () => Promise<File[]>;
  /** Makes a file a picture the household keeps, or gives null when it isn't one or it's too
   *  big. */
  prepare: (file: File) => Promise<Photo | null>;
  /** The address a picture's file shows from, until `hide` is called with it. */
  show: (file: Uint8Array) => string;
  hide: (address: string) => void;
};
