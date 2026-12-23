import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { KindSquare } from "../design/marks";
import { Picture } from "../design/picture";
import { opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { useHolding } from "../moving/holding-context";
import { useRowParts } from "../writing/row-pieces";
import { budgetOf, sumOfKind } from "./budget-now";
import { factsOfKind } from "./kinds";
import { Money } from "./money";

/** The heading of a kind on the Budget's first page, with what it comes to in a month and its share
 *  of what goes out. A tap on it opens the kind. */
export function KindHeading({ kind }: { kind: BudgetKind }) {
  const { id, name, hue } = factsOfKind(kind);
  const { today } = useClock();
  const { open: openPage, prepare } = useFrame();
  const styles = useStyles();
  const parts = useRowParts(id);
  const sum = useView((view) => {
    const now = budgetOf(view, today);
    return now && sumOfKind(now, kind);
  });
  const isHolding = useRead(useHolding().held, (held) => held !== null);
  if (!sum) return null;
  const open = () => openPage(id, "row");
  const ofAll = sum.share && ` · ${sum.share}`;
  return (
    <View ref={parts.row} role="heading" aria-level={2} style={isHolding && styles.stays}>
      <Pressable
        ref={parts.opens}
        role="link"
        aria-label={`Open ${name}, ${sum.now} a month`}
        onPressIn={() => prepare(id, "row")}
        onPress={open}
        {...opensWithEnter(open)}
        style={styles.heading}
      >
        <KindSquare hue={hue} size={14} />
        <View ref={parts.name} style={styles.name}>
          <Words kind="heading">{name}</Words>
        </View>
        <View style={styles.sum}>
          <Money
            two={sum}
            kind="besideHeading"
            after={`${sum.was === null ? " a month" : ""}${ofAll}`}
          />
        </View>
        <Picture icon="next" size={14} line="leading" tone="faint" />
      </Pressable>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    paddingTop: grow(24),
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
  stays: { opacity: 0.8 },
  name: { transformOrigin: "0 0" },
  sum: { flex: 1, minWidth: 0 },
}));
