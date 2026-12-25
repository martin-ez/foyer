/** What a knob sets, from `least` to `most`, in steps: what it's called, what it says of where it is,
 *  `onSlide`, which follows it, and `onSet`, told once it's let go or moved with a key. */
export type Sliding = {
  name: string;
  says: string;
  value: number;
  least: number;
  most: number;
  step: number;
  onSlide: (value: number) => void;
  onSet: (value: number) => void;
};
