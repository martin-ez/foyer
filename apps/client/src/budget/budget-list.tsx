import type { BudgetKindName } from "@foyer/shared";
import { type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import {
  budgetText,
  colours,
  families,
  lines as lineWidths,
  listLooks,
  listText,
  textStyle,
} from "../design/tokens";
import { CapturePlaceContext } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { Question } from "../shell/question";
import type { BudgetState } from "../sync/household-sync";
import { type WaitingLine, withWaiting } from "../tasks/list-document";
import { ListOnLane, useListLive } from "../tasks/list-live";
import { BlockDrafts } from "../text/block-drafts";
import { blockKindOf, markdownOf } from "../text/line-blocks";
import { LineEditor, type LineLook, type LineLooks } from "../text/line-editor";
import { type LinePlace, useLineTyping } from "../text/line-typing";
import type { Line, LineKind } from "../text/lines";
import { describeAmount } from "./bills";
import { kindsOut } from "./breakdown";
import {
  type BudgetDocument,
  type BudgetSection,
  type BudgetWrite,
  budgetRules,
  kindNames,
  writeBudgetSection,
} from "./budget-document";
import type { BudgetEditor } from "./budget-editing";
import { DraftedFigure } from "./drafted-figure";
import type { DraftedBudget } from "./drafts";
import { KindSwatch } from "./kind-swatch";
import { budgetNow } from "./open-draft";
import { formatShare } from "./share";

/** The Budget space's list, as `document` lays it out, each kind's heading, sum and share over its
 *  lines, typed in place as in a space's list, with `onOpenKind` opening a kind. A draft's `document`
 *  is marked against the `plan`'s in the Pencil's blue, and typing changes the draft, unshared. */
export function BudgetList({
  budget,
  document,
  plan,
  drafted,
  editor,
  onOpenKind,
}: {
  budget: BudgetState;
  document: BudgetDocument;
  plan: BudgetDocument;
  drafted: DraftedBudget | null;
  editor: BudgetEditor;
  onOpenKind: (kind: BudgetKindName) => void;
}) {
  const { state } = useHousehold();
  const { space } = budget;
  const editable = state.status === "up-to-date";
  const [writingIn, setWritingIn] = useState<BudgetKindName | null>(null);
  return (
    <View style={styles.list}>
      {document.sections.map((section, index) => (
        <KindSection
          key={section.kind}
          section={section}
          plan={plan}
          out={document.out}
          currency={space.currency}
          spaceId={space.id}
          drafted={drafted}
          editor={editor}
          editable={editable}
          caretLastHere={writingIn === section.kind}
          first={index === 0}
          onOpenKind={onOpenKind}
          onFocus={setWritingIn}
        />
      ))}
    </View>
  );
}

function KindSection({
  section,
  plan,
  out,
  currency,
  spaceId,
  drafted,
  editor,
  editable,
  caretLastHere,
  first,
  onOpenKind,
  onFocus,
}: {
  section: BudgetSection;
  plan: BudgetDocument;
  out: number;
  currency: string;
  spaceId: string;
  drafted: DraftedBudget | null;
  editor: BudgetEditor;
  editable: boolean;
  caretLastHere: boolean;
  first: boolean;
  onOpenKind: (kind: BudgetKindName) => void;
  onFocus: (kind: BudgetKindName) => void;
}) {
  const { state, sync } = useHousehold();
  const live = useListLive(spaceId, state, sync, drafted === null);
  const openItem = useOpenItem();
  const capture = use(CapturePlaceContext);
  const [waiting, setWaiting] = useState<readonly WaitingLine[]>([]);
  const [asking, setAsking] = useState<BudgetWrite | null>(null);
  const latest = useRef(editor);
  latest.current = editor;
  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const now = budgetNow(sync.getState().budget, latest.current);
        const line = now?.listLines.get(lineId);
        if (line) {
          if (line.markdown !== typed) {
            latest.current.editList([{ kind: "editLine", lineId, markdown: typed }]);
          }
          return;
        }
        const item = now?.items.get(lineId);
        const title = typed.trim();
        if (item && title !== "" && item.title !== title) {
          latest.current.editList([{ kind: "retitle", itemId: lineId, title }]);
        }
      }),
    [sync],
  );
  useEffect(() => () => drafts.flush(), [drafts]);

  const lines = withWaiting(section.lines, waiting);
  const apply = (written: BudgetWrite) => {
    drafts.dropAll();
    editor.editList(written.edits);
    const stays = (id: string) => waiting.some(({ line }) => line.id === id);
    const keptInPlace = drafted !== null && written.losing.length > 0;
    setWaiting(
      keptInPlace ? written.waiting.filter(({ line }) => stays(line.id)) : written.waiting,
    );
  };
  const write = (next: readonly Line[]) => {
    const written = writeBudgetSection(section, next);
    if (written.losing.length > 0 && !drafted) setAsking(written);
    else apply(written);
  };
  const place: LinePlace = {
    rules: budgetRules,
    lines,
    editable,
    held: live.held,
    write,
    type: (line) => {
      const at = section.stored.get(line.id);
      if (!at || (at.kind === "item") !== (line.kind === "budget")) {
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, at.kind === "line" ? markdownOf(line) : line.text);
      live.typed(line);
    },
    selected: live.selected,
    behind: (line) => {
      if (drafts.waits(line.id)) return false;
      const at = section.stored.get(line.id);
      if (at?.kind === "line") return at.line.markdown !== markdownOf(line);
      return at?.kind === "item" && at.item.title !== line.text.trim();
    },
    leave: (lineId) => {
      drafts.leave(lineId);
      setWaiting((were) => {
        const still = were.filter(({ line }) => line.id !== lineId);
        return still.length === were.length ? were : still;
      });
    },
    adds: (lineId) =>
      capture
        ? [
            {
              name: "Item here",
              picture: "next",
              act: () => {
                place.finish();
                capture.openFrom({ spaceId, budget: { kind: section.kind, after: lineId } });
              },
            },
          ]
        : [],
    opens: (lineId) => section.stored.get(lineId)?.kind === "item",
    open: (lineId) => {
      drafts.flush();
      typing.stop();
      Keyboard.dismiss();
      openItem(lineId);
    },
    finish: () => {
      drafts.flush();
      typing.stop();
      Keyboard.dismiss();
    },
  };
  const typing = useLineTyping(place);
  const { kind } = section;
  useEffect(() => {
    if (typing.focused) onFocus(kind);
  }, [typing.focused, onFocus, kind]);
  const name = kindNames[section.kind];
  const planSum = plan.sections.find(({ kind }) => kind === section.kind)?.sum ?? section.sum;
  const markOf = (lineId: string) => drafted?.marks.get(lineId) ?? null;
  const amountOf = (line: Line): ReactNode => {
    const figure = line.kind === "budget" ? figureOf(section, line.id, currency) : null;
    if (figure === null) return null;
    const mark = markOf(line.id);
    if (mark === "removed") return <Text style={styles.outAmount}>{figure}</Text>;
    const planned = plan.sections.find(({ stored }) => stored.has(line.id));
    const was = mark === "changed" && planned ? figureOf(planned, line.id, currency) : null;
    const changed = was !== null && was !== figure;
    if (!changed && mark !== "added" && section.paidOff.has(line.id)) {
      return <Text style={styles.paidOff}>{figure}</Text>;
    }
    return (
      <DraftedFigure figure={figure} was={changed ? was : null} added={mark === "added"} smaller />
    );
  };
  const inkOf = (lineId: string): string | null => {
    const mark = markOf(lineId);
    if (mark === "added") return budgetText.draft.ink;
    if (mark !== "changed") return null;
    const item = drafted?.items.get(lineId);
    const planned = drafted?.plan.items.get(lineId);
    if (item && planned) return item.title === planned.title ? null : budgetText.draft.ink;
    const line = drafted?.listLines.get(lineId);
    const plannedLine = drafted?.plan.listLines.get(lineId);
    return line && plannedLine && line.markdown !== plannedLine.markdown
      ? budgetText.draft.ink
      : null;
  };

  return (
    <View style={typing.menu ? styles.raised : null}>
      <ListOnLane
        live={live}
        typing={typing}
        state={state}
        sync={sync}
        editable={editable && caretLastHere}
      />
      <KindHeading
        kind={section.kind}
        sum={section.monthly.size > section.takenOut.size ? section.sum : null}
        planSum={drafted && planSum !== section.sum ? planSum : null}
        out={out}
        planOut={plan.out}
        currency={currency}
        first={first}
        onOpen={
          kindsOut.includes(section.kind) && section.sum > 0 ? () => onOpenKind(section.kind) : null
        }
      />
      {lines.length === 0 ? (
        <Text style={styles.nothing}>Nothing yet</Text>
      ) : (
        <View role="list" aria-label={name} style={{ paddingTop: lookOf(lines[0]?.kind).above }}>
          <LineEditor
            typing={typing}
            listed
            handwriting
            looks={looks}
            editable={editable}
            writers={live.writers}
            live={live.live}
            doneBy={(lineId) => (markOf(lineId) === "removed" ? budgetText.draft.ink : null)}
            inkOf={inkOf}
            around={(line, shown, raised) => (
              <Row amount={amountOf(line)} raised={raised}>
                {shown}
              </Row>
            )}
          />
        </View>
      )}
      {asking ? (
        <Question
          question={
            asking.losing.length === 1
              ? `Delete “${asking.losing[0]?.title}”?`
              : `Delete ${asking.losing.length} items?`
          }
          detail={
            asking.losing.length === 1
              ? "It leaves the budget, with what's written in its document."
              : "They leave the budget, with what's written in their documents."
          }
          keep={{ title: "Cancel", onPress: () => setAsking(null) }}
          go={{
            title: "Delete",
            onPress: () => {
              apply(asking);
              setAsking(null);
            },
          }}
        />
      ) : null}
    </View>
  );
}

function figureOf(section: BudgetSection, itemId: string, currency: string): string | null {
  if (section.paidOff.has(itemId)) return "Paid off";
  const monthly = section.monthly.get(itemId);
  return monthly === undefined ? null : describeAmount(monthly, currency);
}

function KindHeading({
  kind,
  sum,
  planSum,
  out,
  planOut,
  currency,
  first,
  onOpen,
}: {
  kind: BudgetKindName;
  sum: number | null;
  planSum: number | null;
  out: number;
  planOut: number;
  currency: string;
  first: boolean;
  onOpen: (() => void) | null;
}) {
  const share = kind === "income" || sum === null ? null : formatShare(sum, out);
  const planShare = planSum === null || kind === "income" ? null : formatShare(planSum, planOut);
  const said =
    sum === null && planSum === null ? null : (
      <Text style={styles.sum}>
        <DraftedFigure
          figure={describeAmount(sum ?? 0, currency)}
          was={planSum === null ? null : describeAmount(planSum, currency)}
        />
        {" a month"}
        {share ? (
          <>
            {" · "}
            {planSum !== null && share !== planShare ? (
              <Text style={styles.drafted}>{share}</Text>
            ) : (
              share
            )}
          </>
        ) : null}
      </Text>
    );
  const words = (
    <>
      <View style={styles.swatch}>
        <KindSwatch kind={kind} />
      </View>
      <Text role="heading" aria-level={2} style={styles.kindName}>
        {kindNames[kind]}
      </Text>
      {said}
    </>
  );
  const style = [
    styles.kind,
    { paddingTop: first ? budgetText.kind.first : budgetText.kind.above },
  ];
  return onOpen ? (
    <Pressable accessible={false} focusable={false} onPress={onOpen} style={style}>
      {words}
    </Pressable>
  ) : (
    <View style={style}>{words}</View>
  );
}

function Row({
  amount,
  raised,
  children,
}: {
  amount: ReactNode;
  raised: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.row, raised ? styles.raised : null]}>
      <View style={styles.words}>{children}</View>
      {amount === null ? null : <Text style={styles.amount}>{amount}</Text>}
      <View style={styles.rule} />
    </View>
  );
}

function lookOf(kind: LineKind | undefined): LineLook {
  const { look, above, below } =
    kind === "budget"
      ? { look: listLooks.item.look, ...budgetText.item }
      : kind === "heading2" || kind === "heading3"
        ? { look: listLooks[kind].look, ...budgetText.heading }
        : listLooks[blockKindOf(kind ?? "paragraph")];
  const style = textStyle(look);
  return {
    size: look.size,
    lineHeight: Math.round(look.size * (look.lineHeight ?? 1)),
    bold: false,
    above,
    below,
    drop: 0,
    family: style.fontFamily,
    weight: style.fontWeight,
    colour: typeof style.color === "string" ? style.color : undefined,
    letterSpacing: style.letterSpacing,
    capitals: look.capitals,
  };
}

const looks: LineLooks = {
  of: lookOf,
  colour: colours.black,
  family: families.typed,
  step: listText.step,
  marker: listText.step,
  ring: listText.ring,
  paper: colours.surface,
};

const itemLook = listLooks.item.look;

const styles = StyleSheet.create({
  list: { flexGrow: 1 },
  kind: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: budgetText.kind.gap,
    paddingBottom: budgetText.kind.below,
    borderBottomWidth: lineWidths.hairline,
    borderBottomColor: budgetText.kind.rule,
  },
  swatch: { alignSelf: "center" },
  kindName: textStyle(budgetText.kind.name),
  sum: { ...textStyle(budgetText.kind.sum), fontVariant: ["tabular-nums"] },
  nothing: {
    ...textStyle(budgetText.nothing.look),
    paddingTop: budgetText.nothing.above,
    paddingBottom: budgetText.nothing.below,
  },
  row: { flexDirection: "row", alignItems: "flex-end" },
  raised: { zIndex: 1 },
  words: { flex: 1, minWidth: 0 },
  amount: {
    ...textStyle(itemLook),
    fontVariant: ["tabular-nums"],
    paddingLeft: budgetText.amountGap,
    paddingBottom: budgetText.item.below,
  },
  outAmount: { color: budgetText.draft.out },
  paidOff: { color: colours.faint },
  drafted: { color: budgetText.draft.ink },
  rule: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: lineWidths.hairline,
    backgroundColor: budgetText.rule,
  },
});
