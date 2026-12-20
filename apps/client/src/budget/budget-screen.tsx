import type { BudgetKindName } from "@foyer/shared";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  type LayoutChangeEvent,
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
import { CaptureAtFoot, CaptureFrom } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { ViewPlaceContext } from "../shell/in-front";
import { Printed } from "../shell/printed";
import { useSheetsOverList } from "../shell/sheets";
import { TitleRow } from "../shell/title-row";
import { useToday } from "../shell/today";
import { SpaceChips } from "../spaces/space-tools";
import { HandleRoom, handleWidth } from "../text/handle-room";
import { BreakdownSteps } from "./breakdown-steps";
import { Breakdown } from "./breakdown-view";
import { budgetColumn } from "./budget-column";
import { budgetDocument } from "./budget-document";
import { BudgetList } from "./budget-list";
import { BudgetMenu, DraftBar } from "./draft-tools";
import { takenOutOf } from "./drafts";
import { useBudgetEditor, useDrafted } from "./use-open-draft";

/** The Budget space's view: its title row, the monthly breakdown and its list, above it on a phone
 *  and beside it on a wide screen, with the bar of a draft open on the device under the title row.
 *  Until the household has said which space is its budget, it says it's waiting. */
export function BudgetScreen() {
  return (
    <ViewPlaceContext value={budgetPlace}>
      <BudgetView />
    </ViewPlaceContext>
  );
}

const budgetPlace = { kind: "budget" } as const;

function BudgetView() {
  const { state, sync } = useHousehold();
  const layout = useLayout();
  const { wide, margin } = layout;
  const [width, setWidth] = useState(0);
  const [titleHeight, setTitleHeight] = useState(0);
  const column = useRef<HostInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  useSheetsOverList(column, wide);
  const { budget } = state;
  const gutter = Math.max(margin, handleWidth);
  const steps = useMemo(() => new BreakdownSteps(), []);
  const items = budget?.items;
  const listLines = budget?.listLines;
  const statements = budget?.debtStatements;
  const today = useToday();
  const plan = useMemo(
    () =>
      budgetDocument(items?.values() ?? [], listLines?.values() ?? [], {
        on: today,
        statements: statements?.values() ?? [],
      }),
    [items, listLines, statements, today],
  );
  const drafted = useDrafted();
  const editor = useBudgetEditor(drafted);
  const document = useMemo(
    () =>
      drafted
        ? budgetDocument(drafted.items.values(), drafted.listLines.values(), {
            on: today,
            statements: drafted.debtStatements.values(),
            takenOut: takenOutOf(drafted),
          })
        : plan,
    [drafted, plan, today],
  );
  const openKind = useCallback(
    (kind: BudgetKindName) => {
      steps.openKind(kind);
      if (!wide) scroller.current?.scrollTo({ y: 0, animated: !reducingMotion() });
    },
    [steps, wide],
  );

  const title = (
    <TitleRow
      title={budgetName}
      beside={budget ? <SpaceChips space={budget.space} members={state.members} /> : undefined}
    >
      {budget ? (
        <BudgetMenu budget={budget} drafted={drafted} members={state.members} sync={sync} />
      ) : null}
    </TitleRow>
  );
  const draftBar =
    budget && drafted ? (
      <DraftBar
        drafted={drafted}
        budget={budget}
        planOut={plan.out}
        draftOut={document.out}
        members={state.members}
        sync={sync}
      />
    ) : null;
  const currency = budget?.space.currency ?? "";
  const list = budget ? (
    <Printed>
      <ScrollView
        ref={scroller}
        contentContainerStyle={[
          styles.list,
          wide ? null : styles.narrow,
          { paddingLeft: wide ? gutter : margin, paddingRight: margin },
          { paddingBottom: wide ? margin * 2 + sizes.capture.wide : clearOfCapture },
        ]}
      >
        {wide ? null : (
          <View style={styles.aboveList}>
            <Breakdown
              document={document}
              plan={drafted ? plan : undefined}
              currency={currency}
              steps={steps}
              wide={false}
            />
          </View>
        )}
        {editor ? (
          <HandleRoom value={wide ? gutter : margin}>
            <BudgetList
              budget={budget}
              document={document}
              plan={plan}
              drafted={drafted}
              editor={editor}
              onOpenKind={openKind}
            />
          </HandleRoom>
        ) : null}
      </ScrollView>
    </Printed>
  ) : (
    <View style={styles.empty}>
      <Text style={styles.line}>Waiting for the household's budget…</Text>
    </View>
  );

  const capture = budget ? <CaptureFrom spaceId={budget.space.id} /> : null;
  if (!wide) {
    return (
      <View style={styles.fill}>
        <View style={styles.above}>
          {title}
          {draftBar ? <View style={{ paddingHorizontal: margin }}>{draftBar}</View> : null}
        </View>
        {list}
        {capture}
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
        <View style={[styles.above, { paddingLeft: gutter - margin }]}>
          <View onLayout={measureTitle}>{title}</View>
          {draftBar ? <View style={{ paddingRight: margin }}>{draftBar}</View> : null}
        </View>
        {list}
        <CaptureAtFoot inset={margin} />
        {capture}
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
              <Breakdown
                document={document}
                plan={drafted ? plan : undefined}
                currency={currency}
                steps={steps}
                wide
              />
            </ScrollView>
          </Printed>
        </View>
      ) : null}
    </View>
  );
}

const clearOfCapture = sizes.captureCorner.phone.bottom + sizes.capture.phone + spacing.medium;

const ringRoom = budgetText.breakdown.strip.ringed.around + budgetText.breakdown.strip.ringed.width;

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
