import { cards, type LetGoPoint, letGoPoints } from "../design/tokens";

/** Where something lies on the screen, in points from the frame's top-left corner. */
export type Frame = { x: number; y: number; width: number; height: number };

/** Where a place's paper lies on the desk, which its card rises out of and goes back into:
 *  `piled` in a phone's pile, turned `turn` degrees, or lying `open`, as a page beside a list,
 *  where it closes into its cover. */
export type CardHome = { frame: Frame; lies: "piled" | "open"; turn: number };

/** The frame of a card `width` points wide and `tallness` times as tall, in the middle of a window
 *  of `size`, where a card goes before the row has said where it lies. */
export function middleFrame(
  size: { width: number; height: number },
  width: number,
  tallness: number,
): Frame {
  const height = width * tallness;
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
}

/** The cover a paper lying open at `frame` closes into where it lies: a card `tallness` times as
 *  tall as it's wide, as large as fits, in the paper's middle. */
export function coverOn(frame: Frame, tallness: number): Frame {
  const width = Math.min(frame.width, frame.height / tallness);
  const height = width * tallness;
  return {
    x: frame.x + (frame.width - width) / 2,
    y: frame.y + (frame.height - height) / 2,
    width,
    height,
  };
}

/** How far down a view's title is pulled before it lets go to the cards, in a frame `height` points
 *  tall: a quarter of a phone's screen, and a fixed distance on a wide one. */
export function titleLetsGoAfter(height: number, wide: boolean): number {
  return wide ? cards.pullOnWide : height * letGoPoints.pull.goesOnAt;
}

const latestLetGoShareOfThePull = 0.85;

/** How far pulling a view's title down slides its list, point for point with the finger, until it
 *  meets its card, at `card` in the row; and where it lets go: `after` points down, as a share of
 *  that way, flicked as fast as `letGoAt` says. */
export function titlePull(
  after: number,
  card: Frame,
  letGoAt: LetGoPoint,
): { distance: number; letGoAt: LetGoPoint } {
  const distance = Math.max(card.y, after / latestLetGoShareOfThePull, 1);
  return { distance, letGoAt: { ...letGoAt, goesOnAt: after / distance } };
}

/** The share of the way out to the cards that a paper lying open takes to close into its cover,
 *  before the cover travels into the row. */
export const closesBy = 0.35;

/** Where a card drawn `width` points wide at the frame's top-left corner, turned and scaled about
 *  its middle, lies at each step of its way, `at`, from its home, at 0, to the row, at 1: moved
 *  `x` and `y`, scaled by `scale`, turned `turn` degrees, and shown as much as `opacity`. */
export type CardWay = {
  width: number;
  at: number[];
  x: number[];
  y: number[];
  scale: number[];
  turn: number[];
  opacity: number[];
};

/** The way a place's card goes between its `home` and `card`, its place in the row, `tallness`
 *  times as tall as it's wide: out of a pile it rises at once, while a paper lying open first
 *  closes into its cover where it lies, the cover showing as it closes. */
export function cardWay(home: CardHome, card: Frame, tallness: number): CardWay {
  const width = card.width;
  const step = (frame: Frame, turn: number, opacity: number) => {
    const scale = width > 0 ? frame.width / width : 1;
    return {
      x: frame.x + frame.width / 2 - width / 2,
      y: frame.y + (frame.width * tallness) / 2 - (width * tallness) / 2,
      scale,
      turn,
      opacity,
    };
  };
  const inRow = step(card, 0, 1);
  const steps =
    home.lies === "piled"
      ? [
          { at: 0, ...step(home.frame, home.turn, 1) },
          { at: 1, ...inRow },
        ]
      : [
          { at: 0, ...step(coverOn(home.frame, tallness), home.turn, 0) },
          { at: closesBy, ...step(coverOn(home.frame, tallness), home.turn, 1) },
          { at: 1, ...inRow },
        ];
  return {
    width,
    at: steps.map(({ at }) => at),
    x: steps.map(({ x }) => x),
    y: steps.map(({ y }) => y),
    scale: steps.map(({ scale }) => scale),
    turn: steps.map(({ turn }) => turn),
    opacity: steps.map(({ opacity }) => opacity),
  };
}

/** How far apart two touches are. */
export function spread(touches: readonly { pageX: number; pageY: number }[]): number {
  const [a, b] = touches;
  if (!a || !b) return 0;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
