import type { BudgetKindName } from "@foyer/shared";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { budgetName } from "../cards/card-order";
import { reducingMotion } from "../design/motion";
import { text, useLayout } from "../design/styles";
import { budgetText, sizes, spacing } from "../design/tokens";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { ViewPlaceContext } from "../shell/in-front";
import { Printed } from "../shell/printed";
import { useSheetsOverList } from "../shell/sheets";
import { TitleRow } from "../shell/title-row";
import { SpaceChips, SpaceMenu } from "../spaces/space-tools";
import { BreakdownSteps } from "./breakdown-steps";
import { Breakdown } from "./breakdown-view";
import { budgetColumn, handleRoom } from "./budget-column";
import { budgetDocument } from "./budget-document";
import { BudgetList } from "./budget-list";

/** The Budget space's view: its title row, the monthly breakdown and its list. On a phone the
 *  breakdown lies above the list and scrolls with it; a wide screen keeps the list in a column and
 *  the breakdown beside it, where it stays put. Until the household has said which space is its
 *  budget, it says it's waiting. */
export function BudgetScreen() {
  return (
    <ViewPlaceContext value={budgetPlace}>
      <BudgetView />
    </ViewPlaceContext>
  );
}

const budgetPlace = { kind: "budget" } as const;

function BudgetView() {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const { wide, margin } = layout;
  const [width, setWidth] = useState(0);
  const [titleHeight, setTitleHeight] = useState(0);
  const column = useRef<HostInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(0);
  useSheetsOverList(column, wide);
  const { budget } = state;
  const gutter = Math.max(margin, handleRoom);
  const steps = useMemo(() => new BreakdownSteps(), []);
  const items = budget?.items;
  const listLines = budget?.listLines;
  const document = useMemo(
    () => budgetDocument(items?.values() ?? [], listLines?.values() ?? []),
    [items, listLines],
  );
  const openKind = useCallback(
    (kind: BudgetKindName) => {
      steps.openKind(kind);
      if (wide || scrolled.current === 0) return;
      scroller.current?.scrollTo({ y: 0, animated: !reducingMotion() });
    },
    [steps, wide],
  );
  const followScroll = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrolled.current = nativeEvent.contentOffset.y;
  }, []);

  const title = (
    <TitleRow
      title={budgetName}
      beside={budget ? <SpaceChips space={budget.space} members={state.members} /> : undefined}
    >
      {budget ? (
        <SpaceMenu space={budget.space} memberId={member.id} members={state.members} sync={sync} />
      ) : null}
    </TitleRow>
  );
  const currency = budget?.space.currency ?? "";
  const list = budget ? (
    <Printed>
      <ScrollView
        ref={scroller}
        onScroll={wide ? undefined : followScroll}
        scrollEventThrottle={wide ? undefined : scrollFollowed}
        contentContainerStyle={[
          styles.list,
          wide ? null : styles.narrow,
          { paddingLeft: wide ? gutter : margin, paddingRight: margin },
          { paddingBottom: wide ? margin * 2 + sizes.capture.wide : clearOfCapture },
        ]}
      >
        {wide ? null : (
          <View style={styles.aboveList}>
            <Breakdown document={document} currency={currency} steps={steps} wide={false} />
          </View>
        )}
        <BudgetList budget={budget} document={document} onOpenKind={openKind} />
      </ScrollView>
    </Printed>
  ) : (
    <View style={styles.empty}>
      <Text style={styles.line}>Waiting for the household's budget…</Text>
    </View>
  );

  if (!wide) {
    return (
      <View style={styles.fill}>
        <View style={styles.above}>{title}</View>
        {list}
      </View>
    );
  }

  const at = budgetColumn(width, layout, gutter);
  const measure = ({ nativeEvent }: LayoutChangeEvent) => setWidth(nativeEvent.layout.width);
  const measureTitle = ({ nativeEvent }: LayoutChangeEvent) =>
    setTitleHeight(nativeEvent.layout.height);
  const box = { left: at.left - gutter, width: at.width + gutter + margin };
  return (
    <View style={styles.fill} onLayout={measure}>
      <View ref={column} style={[styles.column, box]}>
        <View style={[styles.above, { paddingLeft: gutter - margin }]} onLayout={measureTitle}>
          {title}
        </View>
        {list}
        <CaptureAtFoot inset={margin} />
      </View>
      {budget && width > 0 && titleHeight > 0 ? (
        <View
          style={[
            styles.column,
            { left: at.breakdown.left - ringRoom, width: at.breakdown.width + 2 * ringRoom },
          ]}
        >
          <Printed>
            <ScrollView
              contentContainerStyle={[
                styles.besideList,
                { paddingTop: titleHeight + budgetText.breakdown.below },
              ]}
            >
              <Breakdown document={document} currency={currency} steps={steps} wide />
            </ScrollView>
          </Printed>
        </View>
      ) : null}
    </View>
  );
}

const clearOfCapture = sizes.captureCorner.phone.bottom + sizes.capture.phone + spacing.medium;

/** The room the wide breakdown's column leaves either side of it, for the ring around an opened
 *  cut at the strip's edge. */
const ringRoom = budgetText.breakdown.strip.ringed.around + budgetText.breakdown.strip.ringed.width;

/** How often, in milliseconds, a phone's list tells where it's scrolled to, which says whether the
 *  breakdown above it is out of sight. */
const scrollFollowed = 100;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  column: { position: "absolute", top: 0, bottom: 0 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { flexGrow: 1, paddingTop: spacing.medium },
  narrow: { maxWidth: sizes.column },
  aboveList: { paddingBottom: budgetText.breakdown.above },
  besideList: { paddingBottom: spacing.extraLarge, paddingHorizontal: ringRoom },
});
