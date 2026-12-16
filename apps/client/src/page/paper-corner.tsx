import type { PageGuides } from "@foyer/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { type HostInstance, StyleSheet, Text, View } from "react-native";
import { Sinking } from "../design/buttons";
import { useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { text } from "../design/styles";
import { boxShadow, colours, depth, paces, paperButtonShows, radii, sizes } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { inertOnWeb } from "../shell/inert";
import { focusChosen, focusedByKeyboard, touchFirst, useCornerPointer } from "./corner-pointer";
import { useSheetScale } from "./page-scale";
import {
  atRest,
  type CornerEvent,
  cornerAfter,
  cornerShows,
  type PageTaps,
} from "./paper-corner-state";

const papers: { guides: PageGuides; name: string }[] = [
  { guides: "blank", name: "Blank" },
  { guides: "dots", name: "Dotted" },
  { guides: "grid", name: "Grid" },
  { guides: "lines", name: "Lined" },
];

const { button, corner: inCorner, reach, choice, gap, inset } = sizes.paperCorner;
const switcherWidth = papers.length * choice + (papers.length - 1) * gap + 2 * inset;
const switcherHeight = choice + 2 * inset;

/** A page's paper button, inside the top outer corner of a page `pageWidth` wide: it shows while a
 *  pointer is near, or for a while after a touch, and hovering or pressing it slides out the papers
 *  to choose from, which stay until the pointer leaves or the page is tapped. */
export function PaperCorner({
  pageId,
  pageWidth,
  taps,
}: {
  pageId: string;
  pageWidth: number;
  taps: PageTaps;
}) {
  const { sync } = useHousehold();
  const shown = sync.guidesOf(pageId);
  const scale = useSheetScale();
  const reduceMotion = useReduceMotion();
  const [corner, setCorner] = useState(atRest);
  const [showing] = useState(() => new Motion(0));
  const [opening] = useState(() => new Motion(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const happen = useCallback((event: CornerEvent) => {
    setCorner((before) => cornerAfter(before, event));
    if (event.type !== "opened" && !(event.type === "tapped" && event.near)) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => happen({ type: "timedOut" }), paperButtonShows);
  }, []);
  const keyboard = useRef({ within: false, left: null as ReturnType<typeof setTimeout> | null });
  useEffect(() => {
    if (touchFirst()) happen({ type: "opened" });
    const { current } = keyboard;
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (current.left) clearTimeout(current.left);
    };
  }, [happen]);
  const latestScale = useRef(scale);
  latestScale.current = scale;
  useEffect(
    () =>
      taps.hear((at) => {
        const away = Math.hypot(pageWidth - at.x, at.y) * latestScale.current;
        happen({ type: "tapped", near: away <= reach });
      }),
    [taps, pageWidth, happen],
  );
  const views = {
    corner: useRef<HostInstance>(null),
    button: useRef<HostInstance>(null),
    switcher: useRef<HostInstance>(null),
  };
  useCornerPointer(views, corner.open, reach, (near, over) =>
    happen({ type: "pointed", near, over }),
  );

  const shows = cornerShows(corner);
  useEffect(() => {
    if (shows) showing.to(1, paces.fade);
    else
      showing.to(0, paces.fadeAway, ({ finished }) => {
        if (finished) opening.set(0);
      });
  }, [shows, showing, opening]);
  useEffect(() => {
    if (corner.open) opening.to(1, paces.touch);
    else if (shows) opening.to(0, paces.touch);
  }, [corner.open, shows, opening]);
  const openedByKeyboard = useRef(false);
  useEffect(() => {
    if (!corner.open || !openedByKeyboard.current) return;
    openedByKeyboard.current = false;
    focusChosen(views.switcher);
  }, [corner.open, views.switcher]);
  useEffect(
    () => () => {
      showing.stop();
      opening.stop();
    },
    [showing, opening],
  );

  const focus = {
    onFocus: ({ target }: { target?: unknown }) => {
      keyboard.current.within = focusedByKeyboard(target);
      if (keyboard.current.within) happen({ type: "focused", focused: true });
    },
  };
  const blur = {
    onBlur: () => {
      keyboard.current.within = false;
      if (keyboard.current.left) clearTimeout(keyboard.current.left);
      keyboard.current.left = setTimeout(() => {
        if (!keyboard.current.within) happen({ type: "focused", focused: false });
      });
    },
  };
  const name = papers.find(({ guides }) => guides === shown)?.name ?? "";
  return (
    <View ref={views.corner} style={[styles.corner, { transform: [{ scale: 1 / scale }] }]}>
      <MovedView motion={showing} look={fades} style={styles.place}>
        <View
          ref={views.switcher}
          accessibilityRole="radiogroup"
          accessibilityLabel="The page's paper"
          aria-hidden={!corner.open}
          style={[styles.switcher, corner.open ? styles.passing : styles.untouched]}
          {...inertOnWeb(!corner.open)}
        >
          <MovedView motion={opening} look={fades} style={styles.outline}>
            {null}
          </MovedView>
          {papers.map(({ guides, name }, index) => {
            const chosen = guides === shown;
            return (
              <MovedView
                key={guides}
                motion={opening}
                look={reduceMotion ? fades : slidesOut(index)}
                style={styles.paper}
              >
                <Sinking
                  accessibilityRole="radio"
                  accessibilityLabel={`${name} paper`}
                  aria-checked={chosen}
                  onPress={() => {
                    if (!chosen) sync.setPageGuides(pageId, guides);
                  }}
                  {...focus}
                  {...blur}
                  look={() => [styles.choice, chosen ? styles.chosen : null]}
                >
                  <Picture
                    picture={guides}
                    size={sizes.icon.small}
                    colour={chosen ? colours.page : colours.strong}
                  />
                </Sinking>
                <Text aria-hidden style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
              </MovedView>
            );
          })}
        </View>
        <MovedView motion={opening} look={givesWay} style={styles.buttonPlace}>
          <View
            ref={views.button}
            aria-hidden={corner.open}
            style={shows && !corner.open ? null : styles.untouched}
            {...inertOnWeb(corner.open)}
          >
            <Sinking
              accessibilityRole="button"
              accessibilityLabel={`Paper: ${name}`}
              aria-haspopup
              aria-expanded={corner.open}
              onPress={() => {
                openedByKeyboard.current = keyboard.current.within;
                happen({ type: "pressed" });
              }}
              {...focus}
              {...blur}
              look={() => styles.button}
            >
              <Picture picture={shown} size={sizes.icon.small} colour={colours.strong} />
            </Sinking>
          </View>
        </MovedView>
      </MovedView>
    </View>
  );
}

const fades: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const givesWay: MovedLook = { opacity: { at: [0, 1], is: [1, 0] } };

function slidesOut(index: number): MovedLook {
  const under = switcherWidth - button - inset - index * (choice + gap);
  return { ...fades, translateX: { at: [0, 1], is: [under, 0] } };
}

const styles = StyleSheet.create({
  corner: {
    position: "absolute",
    top: 0,
    right: 0,
    paddingTop: inCorner,
    paddingRight: inCorner,
    transformOrigin: "top right",
    pointerEvents: "box-none",
  },
  passing: { pointerEvents: "box-none" },
  untouched: { pointerEvents: "none" },
  place: { width: switcherWidth, height: switcherHeight, pointerEvents: "box-none" },
  switcher: {
    position: "absolute",
    left: 0,
    top: 0,
    width: switcherWidth,
    height: switcherHeight,
    flexDirection: "row",
    alignItems: "center",
    gap,
    paddingHorizontal: inset,
  },
  outline: {
    position: "absolute",
    left: 0,
    top: 0,
    width: switcherWidth,
    height: switcherHeight,
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(depth.overPage),
  },
  paper: { width: choice, height: choice },
  choice: {
    width: choice,
    height: choice,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
  },
  chosen: { backgroundColor: colours.black },
  name: {
    ...text.paperName,
    position: "absolute",
    top: choice + inset + gap,
    left: -inset,
    right: -inset,
    textAlign: "center",
  },
  buttonPlace: {
    position: "absolute",
    right: 0,
    top: inset,
    pointerEvents: "box-none",
  },
  button: {
    width: button,
    height: button,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(depth.overPage),
  },
});
