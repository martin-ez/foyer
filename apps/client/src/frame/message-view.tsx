import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, Pressable, useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { paces } from "../design/tokens";
import { keepsCaret, onlySpoken } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useAdds } from "./add-button";
import { fitOf, wideLayout } from "./columns";
import { covered, coveredByMessage, coveredPage } from "./covered";
import { useFrame } from "./frame-context";
import { type Message, messages } from "./messages";
import { useSaidAsItChanges } from "./said-as-it-changes";
import { useStore } from "./store";
import { companionOf, type Trail } from "./trail";

const rising = { translateY: track(8, 0), opacity: track(0, 1) };
const fading = { opacity: track(0, 1) };

/** Shows the message there is over everything else, just above the button that adds, or near the
 *  bottom on a page without one, or over the tools of someone who's writing. It rises into place and
 *  leaves by fading. */
export function MessageView() {
  const adds = useAdds();
  const message = useStore(messages.shown);
  const [drawn, setDrawn] = useState<Message | null>(message);
  const said = useSaidAsItChanges(useMemo(() => message && { words: allOf(message) }, [message]));
  const { spacing } = useDesign();
  const styles = useStyles();
  const under = useStore(covered);
  const { beside, used } = usePlaceOnWideScreen(under);
  useEffect(() => {
    if (message) startTransition(() => setDrawn(message));
  }, [message]);
  const leaving = message === null;
  const box = useRef<HostInstance>(null);
  const cover = () => {
    const element = box.current && elementOf(box.current);
    if (!element || leaving || under === 0) return coveredByMessage.set(0);
    const { left, right } = element.getBoundingClientRect();
    const isOverUsed = !used || (left < used.left + used.width && right > used.left);
    const top = (beside?.bottom ?? under + spacing.beside) + element.offsetHeight;
    coveredByMessage.set(isOverUsed ? Math.max(0, top - under) : 0);
  };
  useLayoutEffect(cover);
  useLayoutEffect(() => () => coveredByMessage.set(0), []);
  return (
    <View
      role="status"
      {...said}
      style={[
        styles.place,
        adds && styles.aboveAdd,
        under > 0 && { bottom: under + spacing.beside },
        beside,
      ]}
    >
      {drawn ? (
        <Entering
          key={drawn.id}
          look={leaving ? fading : rising}
          pace={paces.message}
          leaving={leaving}
          left={() => setDrawn(null)}
          style={beside ? styles.fits : styles.wide}
        >
          <View ref={box} onLayout={cover} {...keepsCaret} style={styles.message}>
            <WholeWords words={drawn.words} kind="message" style={styles.words}>
              {(shown) => (
                <Words kind="message" style={styles.said}>
                  {shown}
                </Words>
              )}
            </WholeWords>
            {drawn.offers.map((offer) => (
              <Pressable
                key={offer.title}
                role="button"
                onPress={() => messages.take(offer)}
                style={styles.offer}
              >
                <Words kind="button" tone="onInk" style={styles.underlined}>
                  {offer.title}
                </Words>
              </Pressable>
            ))}
          </View>
        </Entering>
      ) : null}
    </View>
  );
}

/** Has screen readers say what the page shows already, out of sight. */
export function SpokenWords() {
  const spoken = useStore(messages.spoken);
  const said = useSaidAsItChanges(spoken);
  return (
    <View {...said} style={onlySpoken}>
      {spoken ? (
        <Words key={spoken.id} kind="detail">
          {spoken.words}
        </Words>
      ) : null}
    </View>
  );
}

function allOf({ words, offers }: Message): string {
  return [words, ...offers.map(({ title }) => title)].join(". ");
}

function usePlaceOnWideScreen(under: number) {
  const { beside, spacing } = useDesign();
  const { width } = useWindowDimensions();
  const { places, library } = useFrame();
  const { trail } = useStore(places.place);
  const inUse = useStore(places.inUse);
  const pageUnder = useStore(coveredPage);
  if (fitOf(width) === 1) return { beside: null, used: null };
  const companion = companionOf(trail, library.besideOf);
  const steps: Trail = [...trail, ...companion];
  const { columns, first, blocksLeft } = wideLayout(steps, width, beside, library.isWhole);
  const columnOf = (page: string) =>
    columns[steps.slice(first).findIndex(({ id }) => id === page)] ?? null;
  const used = columnOf(inUse);
  const isClear = companion.length > 0 || used === columns[0];
  const other = columns.length === 2 && isClear ? columns[1] : undefined;
  const isUncovered = other && pageUnder !== null && columnOf(pageUnder) !== other;
  const isOver = under > 0 && !isUncovered;
  const place = {
    left: other?.left ?? blocksLeft,
    right: beside.edge,
    bottom: isOver ? under + spacing.beside : beside.message,
  };
  return { beside: place, used };
}

const useStyles = stylesFrom(({ beside, colours, edges, grow, radii, sizes, spacing }) => ({
  place: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: edges.bottom,
    alignItems: "center",
    pointerEvents: "box-none",
    paddingHorizontal: spacing.edge,
  },
  aboveAdd: { bottom: edges.bottom + sizes.add + spacing.beside * 2 },
  wide: { width: "100%", maxWidth: grow(440) },
  fits: { minWidth: beside.leastMessage, maxWidth: beside.mostMessage },
  message: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.touch,
    paddingLeft: spacing.heading,
    borderRadius: radii.message,
    backgroundColor: colours.ink,
  },
  words: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    marginTop: 0,
    marginRight: spacing.close * 2,
  },
  said: { paddingVertical: spacing.beside },
  offer: {
    minWidth: sizes.touch,
    height: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.close,
    marginRight: spacing.close,
  },
  underlined: { textDecorationLine: "underline", textUnderlineOffset: 3 } as object,
}));
