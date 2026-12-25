import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { Dotted } from "../design/dotted";
import { Picture } from "../design/picture";
import type { Tone } from "../design/words";
import { Words } from "../design/words";
import { PageCard } from "../frame/page-card";
import { useClock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { draftsListed, goBackTo, goOnWith, type Listed, throwAway, tryChanges } from "./drafts";

/** The button in the Budget's bar that opens its drafts and earlier plans. */
export function DraftsButton() {
  const [isOpen, setOpen] = useState(false);
  const styles = useStyles();
  return (
    <>
      <Pressable
        role="button"
        aria-label="Drafts and earlier plans"
        aria-expanded={isOpen}
        onPress={() => setOpen(!isOpen)}
        style={styles.button}
      >
        <Picture icon="pencil" size={18} />
        <Words kind="fieldSet">Drafts</Words>
      </Pressable>
      {isOpen ? <DraftsList onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DraftsList({ onClose }: { onClose: () => void }) {
  const household = useHousehold();
  const { today } = useClock();
  const styles = useStyles();
  const { drafts, earlier } = useView((view) => draftsListed(household, view, today));
  const isInDraft = useView((view) => view.draft !== null);
  const closing = (does: () => void) => () => {
    onClose();
    does();
  };
  return (
    <PageCard
      role="group"
      label="Drafts and earlier plans"
      style={styles.card}
      inside={styles.inCard}
      onClose={onClose}
    >
      {drafts.map((each) => (
        <ListedRow
          key={each.id}
          listed={each}
          tone="pencil"
          onPress={closing(() => goOnWith(household, each.id))}
        />
      ))}
      <Choice
        title="Try some changes"
        icon={<Picture icon="add" size={18} line="strong" />}
        onPress={closing(() => tryChanges(household))}
      />
      {isInDraft ? (
        <Choice
          title="Throw this draft away"
          icon={<Picture icon="close" size={18} />}
          onPress={closing(() => throwAway(household))}
        />
      ) : null}
      {earlier.length > 0 ? (
        <View style={styles.earlier}>
          <Words kind="detail">Earlier plans</Words>
        </View>
      ) : null}
      {earlier.map((each) => (
        <ListedRow
          key={each.id}
          listed={each}
          tone="ink"
          onPress={closing(() => goBackTo(household, each.id))}
        />
      ))}
    </PageCard>
  );
}

function ListedRow({
  listed: { name, says },
  tone,
  onPress,
}: {
  listed: Listed;
  tone: Tone;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable role="button" onPress={onPress} style={styles.listed}>
      <Words kind="item" tone={tone}>
        {name}
      </Words>
      <Dotted kind="detail">{says}</Dotted>
    </Pressable>
  );
}

function Choice({ title, icon, onPress }: { title: string; icon: ReactNode; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable role="button" onPress={onPress} style={styles.choice}>
      {icon}
      <Words kind="item" style={styles.title}>
        {title}
      </Words>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(7),
    height: sizes.touch,
    paddingHorizontal: spacing.beside,
  },
  card: {
    right: spacing.beside,
    width: grow(300),
    maxWidth: "94%",
  },
  inCard: { padding: spacing.close },
  listed: {
    paddingVertical: grow(8),
    paddingHorizontal: spacing.edge,
    borderRadius: radii.row,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    minHeight: grow(46),
    paddingVertical: grow(8),
    paddingHorizontal: spacing.edge,
    borderRadius: radii.row,
  },
  title: { flexShrink: 1 },
  earlier: {
    marginTop: spacing.close,
    marginHorizontal: spacing.edge,
    paddingTop: spacing.mark,
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
  },
}));
