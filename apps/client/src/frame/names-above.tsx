import { Fragment, use, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { widthOf } from "../design/measure";
import { Picture } from "../design/picture";
import { families } from "../design/tokens";
import { Words } from "../design/words";
import { useColumn } from "./column";
import { PageTrailContext, useFrame } from "./frame-context";
import { fitNames } from "./names";
import { PageCard } from "./page-card";
import { useStore } from "./store";
import { namedAbove } from "./trail";

type Above = { id: string; index: number; name: string };

/** The names of the pages above the one someone is on, as plain words that go back to each. When
 *  they don't fit, the ones after the first fold into a "…" that lists them. There's less room in a
 *  bar that `hasEnd`. On a wide screen, it's only the one right above. */
export function NamesAbove({ hasEnd }: { hasEnd: boolean }) {
  const { places, library } = useFrame();
  const trail = use(PageTrailContext);
  const isAlone = useColumn() !== null;
  const design = useDesign();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const online = useStore(library.connection.online);
  const [listing, setListing] = useState(false);
  const { grow, sizes } = design;
  const above = namedAbove(trail);
  const named = (isAlone ? above.slice(-1) : above).map((step): Above => {
    return { ...step, name: library.factsOf(step.id, trail[step.index + 1]?.id)?.name ?? "" };
  });
  const { first, folded, last } = fitNames(named, {
    room: width - grow(online ? 78 : 178) - (hasEnd ? sizes.touch : 0),
    gap: grow(23),
    fold: grow(24),
    widthOf: ({ name }) => {
      const { fontSize, fontWeight } = design.text.above;
      const set = { family: families.gabarito, size: fontSize ?? 15, weight: Number(fontWeight) };
      return Math.min(widthOf(name, set) + 1, grow(150));
    },
  });
  const goUp = ({ index }: Above) => places.goUpTo(index);
  if (!first) return null;
  return (
    <View role="navigation" aria-label="Pages above" style={styles.names}>
      <Name name={first.name} widest={grow(150)} onPress={() => goUp(first)} />
      {folded.length > 0 ? (
        <>
          <Between />
          <Name name="…" says="Pages between" expanded={listing} onPress={() => setListing(true)} />
        </>
      ) : null}
      {last.map((above) => (
        <Fragment key={above.id}>
          <Between />
          <Name name={above.name} onPress={() => goUp(above)} />
        </Fragment>
      ))}
      {listing ? (
        <FoldedNames
          names={folded}
          onPress={(above) => {
            setListing(false);
            goUp(above);
          }}
          onClose={() => setListing(false)}
        />
      ) : null}
    </View>
  );
}

function Name({
  name,
  says = `Back to ${name}`,
  widest,
  expanded,
  onPress,
}: {
  name: string;
  says?: string;
  widest?: number;
  expanded?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={says}
      aria-expanded={expanded}
      onPress={onPress}
      style={[styles.name, widest !== undefined && { maxWidth: widest, flexShrink: 0 }]}
    >
      <Words kind="above" numberOfLines={1}>
        {name}
      </Words>
    </Pressable>
  );
}

function Between() {
  const styles = useStyles();
  return (
    <View style={styles.between}>
      <Picture icon="next" size={11} line="small" tone="faint" />
    </View>
  );
}

function FoldedNames({
  names,
  onPress,
  onClose,
}: {
  names: Above[];
  onPress: (above: Above) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  return (
    <PageCard
      role="navigation"
      label="Pages between"
      style={styles.list}
      inside={styles.inList}
      onClose={onClose}
    >
      {names.map((above) => (
        <Pressable
          key={above.id}
          role="button"
          onPress={() => onPress(above)}
          style={styles.listed}
        >
          <Words kind="item" numberOfLines={1}>
            {above.name}
          </Words>
        </Pressable>
      ))}
    </PageCard>
  );
}

const useStyles = stylesFrom(({ grow, radii, sizes, spacing }) => ({
  names: { flexDirection: "row", alignItems: "center" },
  name: {
    flexShrink: 1,
    minWidth: grow(24),
    height: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  between: { flexShrink: 0, marginHorizontal: spacing.close },
  list: {
    left: sizes.touch,
    minWidth: grow(192),
    maxWidth: grow(300),
    borderRadius: radii.list,
  },
  inList: { padding: spacing.close },
  listed: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.mark },
}));
