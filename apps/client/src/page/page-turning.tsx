import type { PageSize } from "@foyer/shared";
import { createContext, type ReactNode, useContext } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useReduceMotion } from "../design/motion";
import { clipped } from "../design/styles";
import { boxShadow, colours, depth, pageTurn, radii } from "../design/tokens";
import { type NextPage, PrintedOnNext } from "./page-bar";
import { leafAngle, turnSteps } from "./page-turn";
import type { Camera } from "./sheet-camera";

/** A notebook's page as it turns: how far, what's printed on the pages before and after it, which
 *  show while it turns, and whether a sideways swipe on it turns it. */
export type PageTurning = {
  /** From -1, the page before lying over this one, through 0, lying open, to 1, turned over to
   *  the next. */
  turn: Animated.Value;
  /** Whether the page is turning, or held by a swipe. */
  moving: boolean;
  /** Whether a finger turns the page, rather than a button: with Reduce Motion on, it then slides
   *  flat, where a button's turn dissolves. */
  byFinger: boolean;
  previous?: NextPage;
  next?: NextPage;
  /** The colour of the notebook's back cover, which lies under its last page as a swipe pulls
   *  that page on. */
  cover?: string;
  canGoBack: boolean;
  canGoOn: boolean;
  /** Whether a sideways swipe turns the page, as on a phone, while it's too narrow to move
   *  sideways. */
  swipes: boolean;
  /** Whether the page is turning on its own, so a touch would stop it where it is. */
  catches: () => boolean;
  /** Takes hold of the page where it lies, stopping it if it's turning, for a swipe across a page
   *  `width` points wide on the screen that touched at `since` and has gone `dx` points by `time`,
   *  in milliseconds, as the touch's events tell them. */
  hold: (width: number, dx: number, time: number, since: number) => void;
  /** Turns the page with the swipe, `dx` points sideways since the finger touched, at `time`. */
  follow: (dx: number, time: number) => void;
  /** Lets go of the page at `time`, at the finger's speed: it turns the rest of the way, or falls
   *  back. */
  letGo: (time: number) => void;
};

/** How the page inside turns, when it's a notebook's. */
export const PageTurningContext = createContext<PageTurning | null>(null);

/** How the page of this view turns, or null when it doesn't. */
export function usePageTurning(): PageTurning | null {
  return useContext(PageTurningContext);
}

/** Where a page lies on its desk as it opens, with its size. */
export type PageFrame = { camera: Camera; size: PageSize };

const flat = "0deg";

function liftedRotateY(acrossTheDesk: number): string {
  return `${-leafAngle(acrossTheDesk)}deg`;
}

/** The shown page, `children`, turned on as `turning` says: lifted toward the eye around its bound
 *  left edge, shaded as it rises, on a bare desk so the page under it shows. What's on it is clipped
 *  to the desk before it's lifted, so it can rise past the desk's edges. */
export function TurningLeaf({
  turning,
  frame,
  children,
}: {
  turning: PageTurning | null;
  frame: PageFrame | null;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  if (!turning) return <Animated.View style={styles.fill}>{children}</Animated.View>;
  const { turn } = turning;
  const box = frame ? boxOf(frame) : null;
  if (reduce) {
    const away =
      !turning.moving || !box
        ? null
        : turning.byFinger
          ? {
              transform: [
                {
                  translateX: turn.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -(box.left + box.width)],
                    extrapolate: "clamp",
                  }),
                },
              ],
            }
          : {
              opacity: turn.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 0],
                extrapolate: "clamp",
              }),
            };
    return <Animated.View style={[styles.leaf, away]}>{children}</Animated.View>;
  }
  const rotateY = turn.interpolate({
    inputRange: [-1, ...turnSteps],
    outputRange: [flat, ...turnSteps.map((step) => liftedRotateY(1 - step))],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      style={[
        styles.leaf,
        box && turning.moving
          ? {
              transformOrigin: originOf(box),
              transform: [{ perspective: box.width * pageTurn.perspective }, { rotateY }],
            }
          : null,
      ]}
    >
      {children}
      {turning.moving && box ? (
        <Animated.View
          style={[
            styles.shade,
            box,
            {
              opacity: turn.interpolate({
                inputRange: [0, 1],
                outputRange: [0, pageTurn.shade],
                extrapolate: "clamp",
              }),
            },
          ]}
        />
      ) : null}
    </Animated.View>
  );
}

/** The next page, lying under the shown one as it turns on, with what's printed on it, or after the
 *  last page the back cover, in its colour, shaded by the page over it, unless Reduce Motion is
 *  on. It lies flat, so it's cut off at the desk's edges, as the shown page is. */
export function UnderTheLeaf({
  turning,
  frame,
}: {
  turning: PageTurning | null;
  frame: PageFrame | null;
}) {
  const reduce = useReduceMotion();
  if (!turning?.moving || !frame) return null;
  const { turn, next, cover } = turning;
  if (!next && !cover) return null;
  const box = boxOf(frame, next?.size);
  return (
    <View style={styles.onTheDesk}>
      <Animated.View
        style={[
          styles.page,
          box,
          next ? null : [styles.cover, { backgroundColor: cover }],
          {
            opacity: turn.interpolate({
              inputRange: [0, 0.001],
              outputRange: [0, 1],
              extrapolate: "clamp",
            }),
          },
        ]}
      >
        {next ? <PrintedOnNext next={next} scale={frame.camera.scale} /> : null}
        {reduce ? null : (
          <Animated.View
            style={[
              styles.shade,
              styles.whole,
              {
                opacity: turn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [pageTurn.shade, 0],
                  extrapolate: "clamp",
                }),
              },
            ]}
          />
        )}
      </Animated.View>
    </View>
  );
}

/** The page before, coming back over the shown one as it turns back: standing on its left edge,
 *  where it's bound, at first, and lying flat over it once it has turned, with what's printed on
 *  it. The shown page is shaded under it. */
export function LeafComingBack({
  turning,
  frame,
}: {
  turning: PageTurning | null;
  frame: PageFrame | null;
}) {
  const reduce = useReduceMotion();
  if (!turning?.moving || !turning.previous || !frame) return null;
  const { turn, previous } = turning;
  const box = boxOf(frame, previous.size);
  if (reduce) {
    const back = turning.byFinger
      ? {
          opacity: turn.interpolate({
            inputRange: [-0.001, 0],
            outputRange: [1, 0],
            extrapolate: "clamp",
          }),
          transform: [
            {
              translateX: turn.interpolate({
                inputRange: [-1, 0],
                outputRange: [0, -(box.left + box.width)],
                extrapolate: "clamp",
              }),
            },
          ],
        }
      : {
          opacity: turn.interpolate({
            inputRange: [-1, 0],
            outputRange: [1, 0],
            extrapolate: "clamp",
          }),
        };
    return (
      <Animated.View style={[styles.page, box, back]}>
        <PrintedOnNext next={previous} scale={frame.camera.scale} />
      </Animated.View>
    );
  }
  const back = turnSteps.map((step) => -step).reverse();
  const rotateY = turn.interpolate({
    inputRange: [...back, 1],
    outputRange: [...back.map((step) => liftedRotateY(-step)), liftedRotateY(0)],
    extrapolate: "clamp",
  });
  return (
    <>
      <Animated.View
        style={[
          styles.shade,
          boxOf(frame),
          {
            opacity: turn.interpolate({
              inputRange: [-1, 0],
              outputRange: [pageTurn.shade, 0],
              extrapolate: "clamp",
            }),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.page,
          box,
          {
            opacity: turn.interpolate({
              inputRange: [-0.001, 0],
              outputRange: [1, 0],
              extrapolate: "clamp",
            }),
            transformOrigin: "0px 50%",
            transform: [{ perspective: box.width * pageTurn.perspective }, { rotateY }],
          },
        ]}
      >
        <PrintedOnNext next={previous} scale={frame.camera.scale} />
      </Animated.View>
    </>
  );
}

type Box = { left: number; top: number; width: number; height: number };

function boxOf({ camera, size }: PageFrame, of: PageSize = size): Box {
  return {
    left: camera.x,
    top: camera.y,
    width: of.width * camera.scale,
    height: of.height * camera.scale,
  };
}

function originOf(box: Box): string {
  return `${box.left}px ${box.top + box.height / 2}px`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  leaf: { flex: 1, ...clipped },
  whole: { left: 0, top: 0, right: 0, bottom: 0 },
  onTheDesk: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    ...clipped,
    pointerEvents: "none",
  },
  page: {
    position: "absolute",
    ...clipped,
    pointerEvents: "none",
    backgroundColor: colours.page,
    boxShadow: boxShadow([...depth.binding, ...depth.page]),
  },
  cover: { borderTopRightRadius: radii.cover, borderBottomRightRadius: radii.cover },
  shade: { position: "absolute", pointerEvents: "none", backgroundColor: colours.fold },
});
