import { memo } from "react";
import { type GestureResponderEvent, Pressable, StyleSheet, View } from "react-native";
import { ChartPart } from "../design/chart-part";
import { stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import { useTicking } from "../design/ticking";
import { keepsCaret, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { messages, named } from "../frame/messages";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import { useClickOnItem, useTapOnWords } from "../writing/clicks";
import { useEditor, useOn, useTyped } from "../writing/editor-context";
import { useRowParts } from "../writing/row-pieces";
import { RowPlace } from "../writing/row-place";
import { TypingField } from "../writing/typing-field";
import { budgetOf, type RowFacts, rowFacts, typedMonthly } from "./budget-now";
import type { BudgetPaper } from "./budget-paper";
import { putBackInDraft } from "./drafts";
import { factsOfKind } from "./kinds";
import { Money } from "./money";

/** A row of the Budget: an item with what it comes to in a month, or a heading. Inside a kind, a bar
 *  says how much of the whole it is, and starts where the one above ended. */
export const BudgetRow = memo(function BudgetRow({
  paper,
  id,
}: {
  paper: BudgetPaper;
  id: string;
}) {
  const { today } = useClock();
  const facts = useView((view) => {
    const now = budgetOf(view, today);
    return now && rowFacts(now, id, paper.pageId);
  });
  if (!facts) return null;
  return facts.isRemoved ? (
    <RemovedRow id={id} facts={facts} />
  ) : (
    <OwnRow paper={paper} id={id} facts={facts} />
  );
});

function OwnRow({ paper, id, facts }: { paper: BudgetPaper; id: string; facts: RowFacts }) {
  const editor = useEditor();
  const household = useHousehold();
  const { open: openRow, prepare } = useFrame();
  const { grow } = useDesign();
  const styles = useStyles();
  const at = { paper, id, parentId: paper.id, isTitle: false };
  const on = useOn(at);
  const typedName = useTyped(id);
  const parts = useRowParts(id);
  const ticking = useTicking(false);
  const isTyping = useRead(editor.on, (now) => now?.paper === paper);
  const isOnline = useStore(household.connection.online);
  const isInDraft = useView(({ draft }) => draft !== null);
  const writer = useRead(household.writers, (all) => (isInDraft ? null : (all.get(id) ?? null)));
  const isHeading = facts.is === "heading";
  const mayType = isHeading || isTyping;
  const canWrite = mayType && (writer === null || on !== null) && (isOnline || editor.canWrite(id));
  const name = typedName ?? writer?.typed?.text ?? facts.name;
  const typed = useView((view) => (on ? typedMonthly(view, id, name) : null));
  const spoken = name || (isHeading ? "Heading" : "No name");
  const { bar } = facts;
  const { hue } = factsOfKind(facts.kind);
  const openPage = () => openRow(id, "row");
  const clicked = useClickOnItem(at, parts, "row", id);
  const tapOnWords = useTapOnWords(at, parts);
  const tapped = (event: MouseEvent) => {
    if (!clicked(event) && canWrite) tapOnWords(event, name.length);
  };
  const pressed = (event?: GestureResponderEvent) => {
    if (event && clicked(event.nativeEvent as unknown as MouseEvent)) return;
    if (mayType && !canWrite) editor.sayWhyNot(id);
    else openPage();
  };
  const kind = isHeading ? "smallHeading" : "item";
  return (
    <RowPlace
      at={at}
      parts={parts}
      writer={writer}
      opens={
        name === "" || isHeading
          ? null
          : { name: spoken, onPress: () => (on ? editor.open() : openPage()) }
      }
      {...({ onClick: tapped } as object)}
    >
      <View
        style={[
          styles.row,
          styles.overOpens,
          isHeading ? styles.heading : styles.item,
          bar !== null && styles.noRule,
        ]}
      >
        <View {...(isHeading ? { role: "heading", "aria-level": 3 } : {})} style={styles.name}>
          <View aria-hidden={canWrite || undefined} style={styles.drawn}>
            <ItemName
              ref={parts.name}
              name={name}
              kind={kind}
              ticking={ticking}
              pencilled={facts.isNew}
              {...(on ? { nameless: isHeading ? "Heading" : "What is it, and how much?" } : {})}
            />
          </View>
          {canWrite ? (
            <TypingField at={at} shown={name} kind={kind} label={isHeading ? "Heading" : "Name"} />
          ) : null}
          {facts.from ? (
            <Words kind="detail" tone="pencil" style={styles.quiet}>
              {`Moved from ${facts.from}`}
            </Words>
          ) : null}
        </View>
        {bar ? (
          <Words kind="besideHeading" style={styles.share}>
            {bar.says}
          </Words>
        ) : null}
        {facts.amount ? (
          <Pressable
            role={isHeading ? "link" : "button"}
            aria-label={
              isHeading
                ? `Open ${spoken}, ${facts.amount.now} a month`
                : `Amount of ${spoken}, ${amountSaid(facts)}`
            }
            {...keepsCaret}
            onPress={isHeading ? openPage : () => editor.openFor(at, "amount")}
            {...(isHeading ? opensWithEnter(openPage) : {})}
            style={[styles.amount, facts.hasBars && styles.lined]}
          >
            <AmountOf facts={facts} typed={typed} />
          </Pressable>
        ) : null}
      </View>
      {bar ? (
        <Pressable
          aria-hidden
          tabIndex={-1}
          {...keepsCaret}
          onPress={openPage}
          style={[styles.groove, isHeading && styles.grooveOfHeading]}
        >
          <ChartPart
            hue={hue}
            shape={`${bar.start} ${bar.share}`}
            style={[styles.bar, barPlace(bar, grow(4))]}
          />
        </Pressable>
      ) : null}
      {canWrite ? null : (
        <Pressable
          ref={parts.opens}
          role={isHeading ? "button" : "link"}
          aria-label={isHeading ? "Why this can’t change now" : spoken}
          onPressIn={mayType ? undefined : () => prepare(id, "row")}
          onPress={pressed}
          {...opensWithEnter(() => pressed())}
          style={[StyleSheet.absoluteFill, styles.opens]}
        />
      )}
    </RowPlace>
  );
}

function RemovedRow({ id, facts }: { id: string; facts: RowFacts }) {
  const household = useHousehold();
  const styles = useStyles();
  const parts = useRowParts(id);
  const ticking = useTicking(true);
  const isHeading = facts.is === "heading";
  const name = facts.name || (isHeading ? "Heading" : "No name");
  const offer = () =>
    messages.say(`This draft takes out ${named(name)}`, {
      title: "Put it back",
      go: () => putBackInDraft(household, id),
    });
  return (
    <View ref={parts.row}>
      <Pressable
        ref={parts.opens}
        role="button"
        aria-label={`${name}, taken out by this draft`}
        onPress={offer}
        style={[styles.row, isHeading ? styles.heading : styles.item]}
      >
        <View style={styles.name}>
          <ItemName
            ref={parts.name}
            name={name}
            kind={isHeading ? "smallHeading" : "item"}
            ticking={ticking}
            tickedBy="blue"
          />
        </View>
        {facts.amount && !isHeading ? (
          <Words kind="amount" style={styles.takenOut}>
            {facts.amount.now}
          </Words>
        ) : null}
      </Pressable>
    </View>
  );
}

function AmountOf({ facts, typed }: { facts: RowFacts; typed: string | null }) {
  const { amount } = facts;
  const kind = facts.is === "heading" ? "sum" : "amount";
  if (!amount) return null;
  if (typed !== null) return <Money two={{ now: typed, was: null }} kind={kind} tone="label" />;
  const { says, was } = amount;
  if (says === "paidOff") {
    return <Money two={{ now: "Paid off", was: null }} kind={kind} tone="label" />;
  }
  if (says === "none") return <Money two={{ now: "Amount", was }} kind={kind} tone="faint" />;
  return <Money two={amount} kind={kind} tone={facts.isAdded ? "pencil" : undefined} />;
}

function amountSaid({ amount }: RowFacts): string {
  if (amount?.says === "none") return "not set yet";
  return amount?.says === "paidOff" ? "paid off" : `${amount?.now} a month`;
}

function barPlace({ start, share }: { start: number; share: number }, least: number) {
  const place = {
    left: `min(${start * 100}%, calc(100% - ${least}px))`,
    width: `max(${least}px, calc(${share * 100}% - 1px))`,
  };
  return place as object;
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.mark },
  overOpens: { zIndex: 2, pointerEvents: "box-none" },
  quiet: { pointerEvents: "none" },
  item: {
    marginHorizontal: spacing.page,
    paddingVertical: spacing.row,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rowRule,
  },
  noRule: { borderBottomColor: "transparent" },
  heading: {
    alignItems: "baseline",
    marginHorizontal: spacing.page,
    paddingTop: spacing.mark,
    paddingBottom: spacing.close,
  },
  name: { flex: 1, minWidth: 0, pointerEvents: "box-none" },
  drawn: { zIndex: 1, pointerEvents: "none" },
  share: {
    pointerEvents: "none",
    lineHeight: grow(22),
    fontVariant: ["lining-nums", "tabular-nums"],
  },
  amount: {
    alignItems: "flex-end",
    marginVertical: -spacing.row,
    paddingVertical: spacing.row,
  },
  lined: { minWidth: grow(58) },
  takenOut: {
    color: colours.crossedOut,
    textDecorationLine: "line-through",
    textDecorationColor: colours.pencil,
    fontVariant: ["lining-nums", "tabular-nums"],
  },
  groove: {
    height: sizes.shareBar,
    marginTop: grow(-4),
    marginBottom: spacing.beside,
    marginHorizontal: spacing.page,
    borderRadius: radii.shareBar,
    backgroundColor: colours.barGroove,
  },
  grooveOfHeading: { marginTop: grow(1) },
  bar: { position: "absolute", top: 0, bottom: 0 },
  opens: { zIndex: 1 },
}));
