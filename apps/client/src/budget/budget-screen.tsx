import { useRef, useState } from "react";
import {
  type HostInstance,
  type LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { budgetName } from "../cards/card-order";
import { text, useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { CaptureAtFoot, CaptureFrom } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { ViewPlaceContext } from "../shell/in-front";
import { Printed } from "../shell/printed";
import { useSheetsOverList } from "../shell/sheets";
import { TitleRow } from "../shell/title-row";
import { SpaceChips, SpaceMenu } from "../spaces/space-tools";
import { budgetColumn, handleRoom } from "./budget-column";
import { BudgetList } from "./budget-list";

/** The Budget space's view: its title row and its list, which a wide screen keeps in a column with
 *  room beside it. Until the household has said which space is its budget, it says it's waiting. */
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
  const column = useRef<HostInstance>(null);
  useSheetsOverList(column, wide);
  const { budget } = state;
  const gutter = Math.max(margin, handleRoom);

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
  const list = budget ? (
    <Printed>
      <ScrollView
        contentContainerStyle={[
          styles.list,
          wide ? null : styles.narrow,
          { paddingLeft: wide ? gutter : margin, paddingRight: margin },
          { paddingBottom: wide ? margin * 2 + sizes.capture.wide : clearOfCapture },
        ]}
      >
        <BudgetList budget={budget} />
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
        <View style={styles.above}>{title}</View>
        {list}
        {capture}
      </View>
    );
  }

  const at = budgetColumn(width, layout, gutter);
  const measure = ({ nativeEvent }: LayoutChangeEvent) => setWidth(nativeEvent.layout.width);
  const box = { left: at.left - gutter, width: at.width + gutter + margin };
  return (
    <View style={styles.fill} onLayout={measure}>
      <View ref={column} style={[styles.column, box]}>
        <View style={[styles.above, { paddingLeft: gutter - margin }]}>{title}</View>
        {list}
        <CaptureAtFoot inset={margin} />
        {capture}
      </View>
    </View>
  );
}

const clearOfCapture = sizes.captureCorner.phone.bottom + sizes.capture.phone + spacing.medium;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  column: { position: "absolute", top: 0, bottom: 0 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { flexGrow: 1, paddingTop: spacing.medium },
  narrow: { maxWidth: sizes.column },
});
