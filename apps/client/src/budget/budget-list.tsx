import type { BudgetKindName } from "@foyer/shared";
import { type ReactNode, useEffect, useMemo, useState } from "react";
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
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { Question } from "../shell/question";
import type { BudgetState } from "../sync/household-sync";
import { type WaitingLine, withWaiting } from "../tasks/list-document";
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
import { KindSwatch } from "./kind-swatch";
import { formatShare } from "./share";

/** The Budget space's list, as `document` lays it out: each kind under its heading with its monthly
 *  sum and share of what goes out, then its headings and items with their monthly amounts. Once up
 *  to date, names and headings are typed in place, lines move within their kind, and an item opens
 *  as its document. Tapping the heading of a kind of money going out opens it with `onOpenKind`. */
export function BudgetList({
  budget,
  document,
  onOpenKind,
}: {
  budget: BudgetState;
  document: BudgetDocument;
  onOpenKind: (kind: BudgetKindName) => void;
}) {
  const { state } = useHousehold();
  const { space } = budget;
  const editable = state.status === "up-to-date";
  return (
    <View style={styles.list}>
      {document.sections.map((section, index) => (
        <KindSection
          key={section.kind}
          section={section}
          out={document.out}
          currency={space.currency}
          spaceId={space.id}
          editable={editable}
          first={index === 0}
          onOpenKind={onOpenKind}
        />
      ))}
    </View>
  );
}

function KindSection({
  section,
  out,
  currency,
  spaceId,
  editable,
  first,
  onOpenKind,
}: {
  section: BudgetSection;
  out: number;
  currency: string;
  spaceId: string;
  editable: boolean;
  first: boolean;
  onOpenKind: (kind: BudgetKindName) => void;
}) {
  const { sync } = useHousehold();
  const openItem = useOpenItem();
  const [waiting, setWaiting] = useState<readonly WaitingLine[]>([]);
  const [asking, setAsking] = useState<BudgetWrite | null>(null);
  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const budget = sync.getState().budget;
        const line = budget?.listLines.get(lineId);
        if (line) {
          if (line.markdown !== typed) {
            sync.editList(spaceId, [{ kind: "editLine", lineId, markdown: typed }]);
          }
          return;
        }
        const item = budget?.items.get(lineId);
        const title = typed.trim();
        if (item && title !== "" && item.title !== title) {
          sync.editList(spaceId, [{ kind: "retitle", itemId: lineId, title }]);
        }
      }),
    [sync, spaceId],
  );
  useEffect(() => () => drafts.flush(), [drafts]);

  const lines = withWaiting(section.lines, waiting);
  const apply = (written: BudgetWrite) => {
    drafts.dropAll();
    sync.editList(spaceId, written.edits);
    setWaiting(written.waiting);
  };
  const write = (next: readonly Line[]) => {
    const written = writeBudgetSection(section, next);
    if (written.losing.length > 0) setAsking(written);
    else apply(written);
  };
  const place: LinePlace = {
    rules: budgetRules,
    lines,
    editable,
    write,
    type: (line) => {
      const at = section.stored.get(line.id);
      if (!at || (at.kind === "item") !== (line.kind === "budget")) {
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, at.kind === "line" ? markdownOf(line) : line.text);
    },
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
  const name = kindNames[section.kind];
  const amountOf = (line: Line): string | null => {
    const monthly = section.monthly.get(line.id);
    return line.kind === "budget" && monthly !== undefined
      ? describeAmount(monthly, currency)
      : null;
  };

  return (
    <View style={typing.menu ? styles.raised : null}>
      <KindHeading
        kind={section.kind}
        sum={section.monthly.size > 0 ? section.sum : null}
        out={out}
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

function KindHeading({
  kind,
  sum,
  out,
  currency,
  first,
  onOpen,
}: {
  kind: BudgetKindName;
  sum: number | null;
  out: number;
  currency: string;
  first: boolean;
  onOpen: (() => void) | null;
}) {
  const share = kind === "income" || sum === null ? null : formatShare(sum, out);
  const said =
    sum === null
      ? null
      : [`${describeAmount(sum, currency)} a month`, ...(share ? [share] : [])].join(" · ");
  const words = (
    <>
      <View style={styles.swatch}>
        <KindSwatch kind={kind} />
      </View>
      <Text role="heading" aria-level={2} style={styles.kindName}>
        {kindNames[kind]}
      </Text>
      {said ? <Text style={styles.sum}>{said}</Text> : null}
    </>
  );
  const style = [
    styles.kind,
    { paddingTop: first ? budgetText.kind.first : budgetText.kind.above },
  ];
  // The breakdown's cuts and lines open a kind for the keyboard and screen readers.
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
  amount: string | null;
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
  rule: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: lineWidths.hairline,
    backgroundColor: budgetText.rule,
  },
});
