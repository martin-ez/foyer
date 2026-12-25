import { View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom } from "../design/design";
import { OutsideArrow } from "../design/marks";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { PageCard } from "../frame/page-card";
import type { EventFacts } from "./other-events";

/** Says when an event from another Google calendar is and whose it is, and leads to Google Calendar
 *  to change it. */
export function EventCard({ event, onClose }: { event: EventFacts; onClose: () => void }) {
  const styles = useStyles();
  const name = event.name || "No name";
  const toGoogle = { href: event.address, hrefAttrs: { target: "_blank", rel: "noreferrer" } };
  return (
    <PageCard
      role="dialog"
      label={name}
      atFoot
      style={styles.card}
      inside={styles.inCard}
      onClose={onClose}
    >
      <View style={styles.title}>
        <Words kind="smallHeading" style={styles.name}>
          {name}
        </Words>
        <PictureButton label="Close" onPress={onClose} style={styles.close}>
          <Picture icon="close" size={19} />
        </PictureButton>
      </View>
      <Words kind="facts" style={styles.beforeClose}>
        {event.when}
      </Words>
      <Words kind="text" tone="ink" style={[styles.beforeClose, styles.whose]}>
        {`From ${event.calendar}. Foyer only shows it.`}
      </Words>
      <View {...toGoogle} style={styles.toGoogle}>
        <Words kind="button" style={styles.underlined}>
          Change it in Google Calendar
        </Words>
        <OutsideArrow tone="ink" />
      </View>
    </PageCard>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  card: {
    left: spacing.edge,
    right: spacing.edge,
    maxWidth: grow(440),
    marginHorizontal: "auto",
  },
  inCard: {
    paddingTop: spacing.heading,
    paddingBottom: spacing.close,
    paddingLeft: spacing.page,
    paddingRight: spacing.row,
  },
  title: { flexDirection: "row", alignItems: "flex-start" },
  name: { flex: 1, minWidth: 0 },
  close: { marginVertical: grow(-10) },
  beforeClose: { marginRight: spacing.mark },
  whose: { marginTop: spacing.close },
  toGoogle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    minHeight: sizes.touch,
  },
  underlined: { textDecorationLine: "underline", textUnderlineOffset: 3 } as object,
}));
