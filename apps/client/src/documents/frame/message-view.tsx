import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { Words } from "../design/words";
import { covered } from "./covered";
import { type Message, messages } from "./messages";
import { useStore } from "./store";

const rising = { translateY: track(8, 0), opacity: track(0, 1) };
const fading = { opacity: track(0, 1) };

/** Shows the message there is over everything else, just above the button that adds, or near the
 *  bottom on a page without one, or over the tools of someone who's writing. It rises into place and
 *  leaves by fading. */
export function MessageView({ aboveAdd }: { aboveAdd: boolean }) {
  const message = useStore(messages.shown);
  const [drawn, setDrawn] = useState<Message | null>(message);
  const { spacing } = useDesign();
  const styles = useStyles();
  const under = useStore(covered);
  useEffect(() => {
    if (message) setDrawn(message);
  }, [message]);
  const leaving = message === null;
  return (
    <View
      role="status"
      aria-live="polite"
      style={[
        styles.place,
        aboveAdd && styles.aboveAdd,
        under > 0 && { bottom: under + spacing.beside },
      ]}
    >
      {drawn ? (
        <Entering
          key={drawn.id}
          look={leaving ? fading : rising}
          pace={paces.message}
          leaving={leaving}
          left={() => setDrawn(null)}
          style={styles.wide}
        >
          <View style={styles.message}>
            <Words kind="message" style={styles.words}>
              {drawn.words}
            </Words>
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

const useStyles = stylesFrom(({ colours, edges, grow, radii, sizes, spacing }) => ({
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
  message: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.touch,
    paddingLeft: spacing.heading,
    borderRadius: radii.message,
    backgroundColor: colours.ink,
  },
  words: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.beside,
    paddingRight: spacing.close,
    marginRight: spacing.close,
  },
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
