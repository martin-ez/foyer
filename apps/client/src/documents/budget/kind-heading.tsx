import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { memo, type Ref, type RefObject, useDeferredValue, useLayoutEffect } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { KindSquare } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { Picture } from "../design/picture";
import { opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { useHolding } from "../moving/holding-context";
import { useRowParts } from "../writing/row-pieces";
import { budgetOf, type SumFacts, sumOfKind } from "./budget-now";
import { factsOfKind } from "./kinds";
import { Money } from "./money";

/** The heading of a kind on the Budget's first page, with what it comes to in a month and its share
 *  of what goes out. A tap on it opens the kind. It draws another sum just after the rows do, so that
 *  a row lands without waiting for it. */
export const KindHeading = memo(function KindHeading({ kind }: { kind: BudgetKind }) {
  const { today } = useClock();
  const parts = useRowParts(factsOfKind(kind).id);
  const sum = useView((view) => {
    const now = budgetOf(view, today);
    return now && sumOfKind(now, kind);
  });
  const later = useDeferredValue(sum);
  const isShown = later !== null;
  usePaleWhileHolding(parts.row, isShown);
  if (!later) return null;
  return (
    <View ref={parts.row} role="heading" aria-level={2}>
      <OpensKind kind={kind} sum={later} opens={parts.opens} title={parts.name} />
    </View>
  );
});

const OpensKind = memo(function OpensKind({
  kind,
  sum,
  opens,
  title,
}: {
  kind: BudgetKind;
  sum: SumFacts;
  opens: Ref<HostInstance>;
  title: Ref<HostInstance>;
}) {
  const { id, name, hue } = factsOfKind(kind);
  const { open: openPage, prepare } = useFrame();
  const styles = useStyles();
  const open = () => openPage(id, "row");
  const ofAll = sum.share && ` · ${sum.share}`;
  return (
    <Pressable
      ref={opens}
      role="link"
      aria-label={`Open ${name}, ${sum.now} a month`}
      onPressIn={() => prepare(id, "row")}
      onPress={open}
      {...opensWithEnter(open)}
      style={styles.heading}
    >
      <KindSquare hue={hue} size={14} />
      <View ref={title} style={styles.name}>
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
  );
});

function usePaleWhileHolding(heading: RefObject<HostInstance | null>, isShown: boolean) {
  const { held } = useHolding();
  useLayoutEffect(() => {
    const view = heading.current;
    if (!isShown || !view) return;
    const show = () => {
      elementOf(view).style.opacity = held.get() ? `${pale}` : "";
    };
    show();
    return held.follow(show);
  }, [heading, held, isShown]);
}

const pale = 0.8;

const useStyles = stylesFrom(({ grow, spacing }) => ({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    paddingTop: grow(24),
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
  name: { transformOrigin: "0 0" },
  sum: { flex: 1, minWidth: 0 },
}));
