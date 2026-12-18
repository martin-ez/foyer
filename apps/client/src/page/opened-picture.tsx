import type { Box } from "@foyer/shared";
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type GestureResponderEvent,
  Image,
  PanResponder,
  PixelRatio,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RoundButton } from "../design/buttons";
import { useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { clipped, text, useLayout } from "../design/styles";
import {
  boxShadow,
  colours,
  depth,
  letGoPoints,
  lines,
  paces,
  pageZoom,
  radii,
  sizes,
  spacing,
  travelPace,
} from "../design/tokens";
import { fingerOf } from "../design/touches";
import { useHousehold } from "../shell/household";
import { useEscapeKey } from "./escape-key";
import { usePictureSource } from "./picture-source";
import {
  doubleTapped,
  fittedIn,
  keptIn,
  type Size,
  unzoomed,
  type Zoomed,
  zoomAbout,
  zoomStops,
} from "./picture-zoom";
import { tapSlop } from "./sticker-drag";

/** A picture's sticker opened large: which sticker and picture, the picture's size in pixels, its
 *  caption, where it's stuck, such as its notebook and page, and where its sticker's paper lay in
 *  the window as it was tapped. */
export type OpenedPicture = {
  stickerId: string;
  imageId: string;
  pixels: Size;
  caption: string;
  where: string;
  from: Box;
};

type Snapshot = { opened: OpenedPicture | null; closing: boolean; count: number };

class OpenedPictures {
  #snapshot: Snapshot = { opened: null, closing: false, count: 0 };
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#snapshot;

  openedSticker = () => this.#snapshot.opened?.stickerId ?? null;

  open(picture: OpenedPicture) {
    this.#set({ opened: picture, closing: false, count: this.#snapshot.count + 1 });
  }

  close() {
    if (this.#snapshot.opened && !this.#snapshot.closing) this.#set({ closing: true });
  }

  gone(count: number) {
    if (this.#snapshot.count === count) this.#set({ opened: null, closing: false });
  }

  #set(change: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }
}

const OpenedPicturesContext = createContext<OpenedPictures | null>(null);

/** Lets the views inside it open a picture's sticker large with `useOpenPicture`, which
 *  `OpenedPictureLayer` draws over them. */
export function OpenedPicturesProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new OpenedPictures());
  return <OpenedPicturesContext value={store}>{children}</OpenedPicturesContext>;
}

function useOpenedPictures(): OpenedPictures {
  const store = use(OpenedPicturesContext);
  if (!store) throw new Error("Pictures open inside an OpenedPicturesProvider.");
  return store;
}

/** Opens a picture's sticker large over everything, growing out of its sticker. */
export function useOpenPicture(): (picture: OpenedPicture) => void {
  const store = useOpenedPictures();
  return (picture) => store.open(picture);
}

/** The id of the sticker whose picture is opened large, until it has shrunk back into it, or null:
 *  its page shows it off the paper meanwhile. */
export function useOpenedSticker(): string | null {
  const store = useOpenedPictures();
  return useSyncExternalStore(store.subscribe, store.openedSticker);
}

/** Draws the picture opened large, over a veil across the whole window, growing out of its sticker
 *  and shrinking back into it once put back: by its ✕, Escape, a tap on the desk or a swipe down.
 *  Lay it over the whole window, over the sheets. */
export function OpenedPictureLayer() {
  const store = useOpenedPictures();
  const { opened, closing, count } = useSyncExternalStore(store.subscribe, store.snapshot);
  const [window, setWindow] = useState<Size>({ width: 0, height: 0 });
  return (
    <View
      style={[styles.layer, opened ? null : styles.passing]}
      pointerEvents={opened ? "auto" : "none"}
      onLayout={({ nativeEvent }) =>
        setWindow({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
      }
    >
      {opened && window.width > 0 ? (
        <Opened
          key={count}
          opened={opened}
          closing={closing}
          window={window}
          onClose={() => store.close()}
          onGone={() => store.gone(count)}
        />
      ) : null}
    </View>
  );
}

const along: MovedLook["translateX"] = { at: [0, 1], is: [0, 1] };

function Opened({
  opened,
  closing,
  window,
  onClose,
  onGone,
}: {
  opened: OpenedPicture;
  closing: boolean;
  window: Size;
  onClose: () => void;
  onGone: () => void;
}) {
  const { state } = useHousehold();
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [motions] = useState(() => ({
    grow: new Motion(0),
    pull: new Motion(0),
    scale: new Motion(1),
    x: new Motion(0),
    y: new Motion(0),
  }));
  const thumbnail = usePictureSource(opened.imageId, "thumbnail");
  const picture = usePictureSource(opened.imageId, "picture");
  const place = useMemo(
    () => placeOpened(opened, window, wide, insets.top, insets.bottom),
    [opened, window, wide, insets.top, insets.bottom],
  );
  const { shown, mat } = place;
  const stops = zoomStops(opened.pixels, shown, PixelRatio.get());
  const latest = useRef({ place, stops, onClose, onGone, closing });
  latest.current = { place, stops, onClose, onGone, closing };
  const zoom = useRef<Zoomed>(unzoomed);
  const stuckOn = state.stickers.has(opened.stickerId);

  useEscapeKey(onClose, !closing);

  useEffect(() => {
    if (!stuckOn) onClose();
  }, [stuckOn, onClose]);

  useLayoutEffect(() => {
    const { grow, pull } = motions;
    if (closing) {
      const pace = travelPace("out", reduce);
      pull.to(0, pace);
      grow.to(0, pace, ({ finished }) => {
        if (finished) latest.current.onGone();
      });
      return;
    }
    grow.to(1, travelPace("in", reduce));
  }, [motions, closing, reduce]);

  const responder = useMemo(() => {
    const zoomTo = (to: Zoomed, gliding: boolean) => {
      zoom.current = to;
      for (const key of ["scale", "x", "y"] as const) {
        if (gliding) motions[key].to(to[key], paces.settle);
        else motions[key].set(to[key]);
      }
    };
    const fromMiddle = (x: number, y: number) => {
      const { box } = latest.current.place;
      return { x: x - (box.x + box.width / 2), y: y - (box.y + box.height / 2) };
    };
    let gesture: {
      start: Zoomed;
      pinch: { distance: number; start: Zoomed } | null;
      moved: boolean;
      pulled: number;
    } | null = null;
    let lastTap: { at: number; x: number; y: number } | null = null;
    const tapped = (event: GestureResponderEvent) => {
      const { pageX: x, pageY: y, timestamp } = event.nativeEvent;
      const { place, stops, onClose } = latest.current;
      const { box } = place;
      const onPicture =
        x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
      if (!onPicture) {
        lastTap = null;
        onClose();
        return;
      }
      const again =
        lastTap !== null &&
        timestamp - lastTap.at < pageZoom.doubleTap &&
        Math.hypot(x - lastTap.x, y - lastTap.y) < sizes.touchTarget;
      lastTap = again ? null : { at: timestamp, x, y };
      if (again) zoomTo(doubleTapped(zoom.current, fromMiddle(x, y), place.shown, stops), true);
    };
    const letGo = (event: GestureResponderEvent, speed: number, tap: boolean) => {
      const was = gesture;
      gesture = null;
      if (!was || latest.current.closing) return;
      if (!was.moved) {
        if (tap) tapped(event);
        return;
      }
      if (was.pulled === 0) return;
      const { place, onClose } = latest.current;
      const { goesOnAt, flick } = letGoPoints.pull;
      if (was.pulled > place.box.height * goesOnAt || speed > flick) onClose();
      else motions.pull.to(0, paces.settle);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        gesture = { start: zoom.current, pinch: null, moved: false, pulled: 0 };
      },
      onPanResponderMove: (event) => {
        if (!gesture || latest.current.closing) return;
        const { place, stops } = latest.current;
        const [one, two] = event.nativeEvent.touches;
        if (one && two) {
          const distance = Math.hypot(one.pageX - two.pageX, one.pageY - two.pageY);
          const middle = fromMiddle((one.pageX + two.pageX) / 2, (one.pageY + two.pageY) / 2);
          gesture.moved = true;
          if (gesture.pulled > 0) {
            gesture.pulled = 0;
            motions.pull.to(0, paces.settle);
          }
          if (!gesture.pinch) {
            gesture.pinch = { distance: Math.max(distance, 1), start: zoom.current };
            return;
          }
          const { start } = gesture.pinch;
          const scale = (start.scale * distance) / gesture.pinch.distance;
          zoomTo(zoomAbout(start, scale, middle, place.shown, stops.most), false);
          return;
        }
        if (gesture.pinch) return;
        const { dx, dy } = fingerOf(event);
        if (!gesture.moved && Math.hypot(dx, dy) <= tapSlop) return;
        gesture.moved = true;
        const { start } = gesture;
        if (start.scale > 1) {
          zoomTo(
            keptIn({ ...start, x: start.x + dx, y: start.y + dy }, place.shown, stops.most),
            false,
          );
          return;
        }
        gesture.pulled = Math.max(0, dy);
        motions.pull.set(gesture.pulled);
      },
      onPanResponderRelease: (event, { vy }) => letGo(event, vy, true),
      onPanResponderTerminate: (event, { vy }) => letGo(event, vy, false),
    });
  }, [motions]);

  const growing = useMemo((): MovedLook => {
    if (reduce) return { opacity: { at: [0, 1], is: [0, 1] } };
    const { box } = place;
    const from = opened.from;
    const scale = from.width / box.width;
    const x = from.x + (scale * box.width) / 2 - (box.x + box.width / 2);
    const y = from.y + (scale * box.height) / 2 - (box.y + box.height / 2);
    return {
      translateX: { at: [0, 1], is: [x, 0] },
      translateY: { at: [0, 1], is: [y, 0] },
      scale: { at: [0, 1], is: [scale, 1] },
    };
  }, [reduce, place, opened.from]);

  const label = opened.caption === "" ? "Picture" : opened.caption;
  return (
    <View
      style={StyleSheet.absoluteFill}
      role="dialog"
      aria-label={`${label}, the picture opened`}
      aria-modal
      onAccessibilityEscape={onClose}
      {...responder.panHandlers}
    >
      <MovedView motion={motions.grow} look={shows} style={StyleSheet.absoluteFill}>
        <MovedView motion={motions.pull} look={pulledVeil} style={styles.veil}>
          {null}
        </MovedView>
      </MovedView>
      <MovedView motion={motions.pull} look={pulledDown} style={StyleSheet.absoluteFill}>
        <MovedView
          motion={motions.grow}
          look={growing}
          style={[styles.mat, { left: place.box.x - mat, top: place.box.y - mat, padding: mat }]}
        >
          <View
            style={[styles.photo, shown]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={label}
          >
            <MovedView motion={motions.x} look={{ translateX: along }} style={shown}>
              <MovedView motion={motions.y} look={{ translateY: along }} style={shown}>
                <MovedView motion={motions.scale} look={{ scale: along }} style={shown}>
                  {thumbnail ? (
                    <Image source={thumbnail} style={styles.fill} resizeMode="cover" />
                  ) : null}
                  {picture ? (
                    <Image source={picture} style={styles.fill} resizeMode="cover" />
                  ) : null}
                </MovedView>
              </MovedView>
            </MovedView>
            <View style={styles.edge} />
          </View>
        </MovedView>
        <MovedView
          motion={motions.grow}
          look={wordsShow}
          style={[
            styles.words,
            { left: place.words.x, top: place.words.y, width: place.words.width },
          ]}
        >
          {opened.caption === "" ? null : (
            <Text style={[text.openedCaption, styles.centred]} numberOfLines={2}>
              {opened.caption}
            </Text>
          )}
          <Text style={[text.openedWhere, styles.centred]} numberOfLines={1}>
            {opened.where}
          </Text>
        </MovedView>
      </MovedView>
      <MovedView
        motion={motions.grow}
        look={shows}
        style={[styles.close, { top: place.closeTop, right: place.closeRight }]}
      >
        <RoundButton label="Put the picture back" picture="close" look="paper" onPress={onClose} />
      </MovedView>
    </View>
  );
}

const shows: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };
const wordsShow: MovedLook = { opacity: { at: [0, 0.6, 1], is: [0, 0, 1] } };
const pulledDown: MovedLook = { translateY: along };
const pulledVeil: MovedLook = { opacity: { at: [0, sizes.touchTarget * 8], is: [1, 0.4] } };

/** Where a picture opened large lies in a window `window` big: as large as fits between the
 *  window's sides and the room for its ✕ above and below it, with its words under it, in the
 *  middle of the window. */
function placeOpened(
  opened: OpenedPicture,
  window: Size,
  wide: boolean,
  insetTop: number,
  insetBottom: number,
) {
  const { gap, captionGap } = sizes.openedPicture;
  const mat = wide ? sizes.openedPicture.mat.wide : sizes.openedPicture.mat.phone;
  const side = wide ? spacing.extraLarge : spacing.small;
  const end = sizes.touchTarget + spacing.small;
  const caption = opened.caption === "" ? 0 : lineHeightOf(text.openedCaption) + captionGap;
  const words = gap + caption + lineHeightOf(text.openedWhere);
  const top = insetTop + end;
  const height = window.height - top - insetBottom - end;
  const shown = fittedIn(opened.pixels, {
    width: window.width - 2 * (side + mat),
    height: height - 2 * mat - words,
  });
  const figure = shown.height + 2 * mat + words;
  const x = (window.width - shown.width) / 2;
  const y = top + Math.max(0, (height - figure) / 2) + mat;
  return {
    shown,
    mat,
    box: { x, y, width: shown.width, height: shown.height },
    words: { x: x - mat, y: y + shown.height + mat + gap, width: shown.width + 2 * mat },
    closeTop: Math.max(insetTop, spacing.small) + spacing.medium,
    closeRight: wide ? spacing.extraLarge : spacing.medium,
  };
}

function lineHeightOf(style: { lineHeight?: number; fontSize?: number }): number {
  return style.lineHeight ?? style.fontSize ?? 0;
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  passing: { pointerEvents: "none" },
  veil: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colours.deskOver,
  },
  mat: {
    position: "absolute",
    backgroundColor: colours.sticker,
    borderRadius: radii.paper,
    boxShadow: boxShadow(depth.lifted),
  },
  photo: { backgroundColor: colours.shade, ...clipped },
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  edge: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderWidth: lines.hairline,
    borderColor: colours.photoEdge,
    pointerEvents: "none",
  },
  words: { position: "absolute", gap: sizes.openedPicture.captionGap, pointerEvents: "none" },
  centred: { textAlign: "center" },
  close: { position: "absolute" },
});
