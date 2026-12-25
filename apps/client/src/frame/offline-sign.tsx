import { useEffect, useState } from "react";
import { Pressable, type StyleProp, useWindowDimensions, View, type ViewStyle } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { clock, dayAt } from "../household/clock";
import { dayWords } from "../household/date-words";
import { waitingWords } from "./connection";
import { useFrame } from "./frame-context";
import { PageCard } from "./page-card";
import { useSaidAsItChanges } from "./said-as-it-changes";
import { useStore } from "./store";

const narrowestTablet = 600;

/** Says Foyer is offline, at the top right of every page, for as long as it is. It opens a card
 *  with what still works, how many changes wait on this device, and a way to try again. */
export function OfflineSign() {
  const offline = useOffline();
  const styles = useStyles();
  if (!offline) return null;
  return (
    <>
      <Pressable
        role="button"
        aria-expanded={offline.isOpen}
        onPress={offline.onPress}
        style={styles.sign}
      >
        <Picture icon="offline" size={20} line="strong" tone="label" />
        <Words kind="button" tone="label">
          Offline
        </Words>
      </Pressable>
      {offline.isOpen ? <OfflineCard style={styles.underSign} onClose={offline.onClose} /> : null}
    </>
  );
}

/** Whether the card about being offline is open, and what opens and closes it, or null while Foyer
 *  is online. */
export function useOffline() {
  const online = useStore(useFrame().library.connection.online);
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (online) setOpen(false);
  }, [online]);
  if (online) return null;
  return { isOpen, onPress: () => setOpen(!isOpen), onClose: () => setOpen(false) };
}

/** The card about being offline, where `style` puts it to the sides: under the bar, or `atFoot` of
 *  the screen, as `PageCard` has it. */
export function OfflineCard({
  atFoot = false,
  style,
  onClose,
}: {
  atFoot?: boolean | number;
  style: StyleProp<ViewStyle>;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { connection } = useFrame().library;
  const waiting = useStore(connection.waiting);
  const limited = useStore(connection.limited);
  const trying = useStore(connection.trying);
  const title = limited ? "Today’s limit is reached" : "You’re offline";
  const again = trying ? "Trying…" : "Try again";
  const said = useSaidAsItChanges(again);
  return (
    <PageCard
      role="dialog"
      label={title}
      atFoot={atFoot}
      style={[styles.card, style]}
      inside={styles.inCard}
      onClose={onClose}
    >
      <Words kind="smallHeading">{title}</Words>
      <Words kind="text" tone="ink" style={styles.words}>
        {limited ? "Foyer is back in step once the limit starts again. Until then, you" : "You"} can
        read, tick, move and add lines. Words that are already here can change once you’re back.
      </Words>
      <Words kind="facts" style={styles.waiting}>
        {waitingWords(waiting, width < narrowestTablet ? "phone" : "device", Date.now(), (at) =>
          dayWords(dayAt(at), clock.get().today),
        )}
      </Words>
      <View {...said} style={styles.again}>
        <Button title={again} main onPress={() => connection.tryAgain()} />
      </View>
    </PageCard>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  sign: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    height: sizes.touch,
    paddingHorizontal: spacing.close,
  },
  underSign: { right: spacing.beside },
  card: {
    width: grow(306),
    maxWidth: "94%",
  },
  inCard: { padding: spacing.card },
  words: { marginTop: spacing.close },
  again: { alignItems: "flex-start" },
  waiting: { marginTop: spacing.close, marginBottom: spacing.mark },
}));
