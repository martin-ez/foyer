import {
  type BudgetKindName,
  budgetKindName,
  budgetKindNamed,
  budgetKinds,
  newId,
  parseRepeat,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MonthPicker } from "../capture/month-picker";
import { Button, PictureButton } from "../design/buttons";
import { Field } from "../design/field";
import { Lifted, LiftedMenu, LiftedMenuItem } from "../design/menu";
import { Picture } from "../design/pictures";
import { text, useLayout } from "../design/styles";
import {
  boxShadow,
  budgetText,
  colours,
  depth,
  documents,
  lines as lineWidths,
  radii,
  sizes,
  spacing,
  textStyle,
} from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useCloseLayer, useLayerHandle } from "../shell/layers";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import type { BudgetState, HouseholdSync } from "../sync/household-sync";
import { documentLooks } from "../tasks/document-looks";
import { type WaitingLine, withWaiting } from "../tasks/list-document";
import { usePullAtTop } from "../tasks/pull-at-top";
import { BlockDrafts } from "../text/block-drafts";
import { markdownOf } from "../text/line-blocks";
import { LineEditor } from "../text/line-editor";
import { type LinePlace, useLineTyping } from "../text/line-typing";
import type { Line } from "../text/lines";
import { itemLineRules, itemLines, writeItemLines } from "./budget-document";
import {
  amountAsTyped,
  type BudgetField,
  type BudgetItemFields,
  type BudgetRow,
  type BudgetRows,
  balanceOn,
  debtRows,
  describeDue,
  howOftenChoices,
  howOftenOf,
  latestRate,
  latestStatement,
  nextDue,
  parseAmount,
  parseRate,
  paymentRows,
  rateAsTyped,
  statementsOf,
  twiceAMonth,
} from "./budget-item";
import { KindSwatch } from "./kind-swatch";

type Changing =
  | { readonly what: "amount" | "balance" | "rate" | "repeat" | "paid" | "kind" }
  | { readonly what: "date" | "statement" };

/** A budget item opened as its document, in a layer: its name with its kind, which is changed from
 *  there, and the Budget space; its description, typed as a task's document is; then what was
 *  entered, each line changed in place where it's tapped; and for a Debt, its balance and rate and
 *  what Foyer works out from them. */
export function BudgetItemDocument({ item }: { item: Item }) {
  const { state, sync } = useHousehold();
  const close = useCloseLayer();
  const handle = useLayerHandle();
  const today = useToday();
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const atTop = useRef(true);
  const pull = usePullAtTop(handle, atTop);
  const [changing, setChanging] = useState<Changing | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const { budget } = state;
  const kind = budgetKindName(item.budgetKind);
  const currency = budget?.space.currency ?? "";
  const statements = useMemo(
    () => statementsOf(item.id, budget?.debtStatements.values() ?? []),
    [item.id, budget?.debtStatements],
  );
  if (!kind) return null;

  const fields: BudgetItemFields = {
    kind,
    amount: item.amount,
    repeat: item.repeat,
    date: item.date,
    paidByHand: item.paidByHand,
  };
  const payment = paymentRows(fields, currency, today);
  const debt = kind === "debt" ? debtRows(fields, statements, currency, today) : null;
  const phone = !wide;
  const across = phone ? documents.phone.across : documents.inset.across;
  const tapped = (then: () => void) => () => {
    if (!handle.justPulled()) then();
  };
  const toggle = (what: Changing["what"]) =>
    setChanging((was) => (was?.what === what ? null : ({ what } as Changing)));
  const done = () => setChanging(null);
  const menuOpen =
    changing?.what === "repeat" ||
    changing?.what === "paid" ||
    changing?.what === "kind" ||
    changing?.what === "statement";

  const rowsOf = (section: BudgetRows, beside?: ReactNode, lifted?: ReactNode) => (
    <Section
      key={section.name}
      name={section.name}
      beside={beside}
      lifted={lifted}
      raised={raises(section)}
    >
      {section.rows.map((row) => (
        <RowOf
          key={row.label}
          row={row}
          item={item}
          currency={currency}
          changing={changing}
          today={today}
          statements={statements}
          sync={sync}
          onTap={(field) =>
            field === "rate" && statements.length === 0
              ? setChanging({ what: "statement" })
              : field === "date"
                ? setChanging({ what: "date" })
                : toggle(field)
          }
          onDone={done}
        />
      ))}
    </Section>
  );
  const raises = (section: BudgetRows) =>
    menuOpen &&
    section.rows.some(
      (row) =>
        row.changes === changing?.what ||
        (changing?.what === "statement" && row.changes === "balance"),
    );

  return (
    <View
      style={[
        styles.fill,
        phone
          ? { paddingTop: insets.top + documents.phone.top, paddingHorizontal: across }
          : { paddingTop: documents.inset.top, paddingHorizontal: across },
      ]}
    >
      <View
        {...handle.props}
        style={[styles.head, changing?.what === "kind" ? styles.raised : null]}
      >
        <View style={styles.titleRow}>
          <View style={styles.titles}>
            <Text role="heading" aria-level={1} style={[titleLook, phone ? phoneTitle : null]}>
              {item.title}
            </Text>
            <View style={styles.secondLine}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${kindName(kind)}, in Budget`}
                accessibilityHint="Asks what kind of item it is"
                aria-expanded={changing?.what === "kind"}
                onPress={tapped(() => toggle("kind"))}
                style={styles.kind}
              >
                <View style={styles.swatch}>
                  <KindSwatch kind={kind} />
                </View>
                <Text style={lineLook}>{kindName(kind)}</Text>
              </Pressable>
              <Text aria-hidden style={lineLook}>
                ·
              </Text>
              <View aria-hidden style={styles.space}>
                {budget ? <SpaceTab colour={budget.space.colour} /> : null}
                <Text style={lineLook}>Budget</Text>
              </View>
            </View>
            <Lifted shown={changing?.what === "kind"} from="below" style={styles.menu}>
              <KindMenu
                kind={kind}
                onChoose={(chosen) => {
                  done();
                  if (chosen === kind) return;
                  const dated = chosen !== "budget" && kind === "budget";
                  sync.setBudgetKind(item.id, budgetKindNamed(chosen), dated ? today : "");
                }}
              />
            </Lifted>
          </View>
          <View style={styles.close}>
            <PictureButton label={`Close ${item.title}`} picture="cross" quiet onPress={close} />
          </View>
        </View>
      </View>
      <View style={styles.fill} {...(phone ? pull : null)}>
        <ScrollView
          style={[styles.fill, { marginHorizontal: -across }]}
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: across, paddingBottom: insets.bottom + spacing.large },
          ]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          bounces={!phone}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            atTop.current = nativeEvent.contentOffset.y <= 0;
          }}
        >
          {menuOpen ? (
            <Pressable
              accessibilityLabel="Close the menu"
              onPress={done}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {budget ? (
            <Description
              item={item}
              budget={budget}
              sync={sync}
              editable={state.status === "up-to-date"}
            />
          ) : null}
          {rowsOf(payment)}
          {debt ? (
            <>
              {rowsOf(
                debt.balance,
                <Button
                  title="Set from a statement"
                  small
                  aria-expanded={changing?.what === "statement"}
                  onPress={tapped(() => toggle("statement"))}
                />,
                <Lifted
                  shown={changing?.what === "statement"}
                  from="below"
                  style={[styles.statement, phone ? styles.statementPhone : null]}
                >
                  <StatementCard
                    onHeight={setCardHeight}
                    item={item}
                    fields={fields}
                    currency={currency}
                    today={today}
                    statements={statements}
                    sync={sync}
                    onClose={done}
                  />
                </Lifted>,
              )}
              <Section name={debt.workedOut.name} raised={false}>
                {debt.workedOut.rows.length === 0 ? (
                  <Text style={styles.nothing}>
                    Set a balance and a yearly rate to work these out.
                  </Text>
                ) : (
                  debt.workedOut.rows.map((row) => (
                    <PrintedRow key={row.label} row={row} chevron={false} />
                  ))
                )}
              </Section>
              {changing?.what === "statement" ? <View style={{ height: cardHeight }} /> : null}
            </>
          ) : null}
        </ScrollView>
      </View>
      {changing?.what === "date" ? (
        <DueSheet
          item={item}
          due={nextDue(fields, today)}
          today={today}
          onClose={done}
          onPick={(date) => {
            done();
            if (date === item.date) return;
            const rule = parseRepeat(item.repeat);
            const twice = rule?.frequency === "monthly" && rule.on && "days" in rule.on;
            sync.setBudgetDate(
              item.id,
              date,
              twice ? { frequency: "monthly", interval: 1, on: twiceAMonth(date) } : undefined,
            );
          }}
        />
      ) : null}
    </View>
  );
}

const kindNames: Readonly<Record<BudgetKindName, string>> = {
  income: "Income",
  expense: "Expense",
  debt: "Debt",
  subscription: "Subscription",
  budget: "Budget",
};

function kindName(kind: BudgetKindName): string {
  return kindNames[kind];
}

/** A section of the document: its printed name, with what goes `beside` it and what's `lifted`
 *  out from under it, over its lines. `raised` over the sections after it while something lifts
 *  out of it or one of its lines. */
function Section({
  name,
  beside,
  lifted,
  raised,
  children,
}: {
  name: string;
  beside?: ReactNode;
  lifted?: ReactNode;
  raised: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.section, raised ? styles.raised : null]}>
      <View style={[styles.sectionHead, raised ? styles.raised : null]}>
        <Text role="heading" aria-level={2} style={nameLook}>
          {name}
        </Text>
        {beside}
        {lifted}
      </View>
      {children}
    </View>
  );
}

/** A line of a section: what it says, tapped to change it in place where it `changes` something,
 *  or a field to type it in while it's being changed. */
function RowOf({
  row,
  item,
  currency,
  changing,
  today,
  statements,
  sync,
  onTap,
  onDone,
}: {
  row: BudgetRow;
  item: Item;
  currency: string;
  changing: Changing | null;
  today: string;
  statements: ReturnType<typeof statementsOf>;
  sync: HouseholdSync;
  onTap: (field: BudgetField) => void;
  onDone: () => void;
}) {
  const field = row.changes;
  if (field === null) return <PrintedRow row={row} chevron={false} />;
  const open = changing?.what === field;
  if (open && (field === "amount" || field === "balance" || field === "rate")) {
    const latest = latestStatement(statements, today);
    const rate = latestRate(statements, today);
    const typed =
      field === "amount"
        ? amountAsTyped(item.amount, currency)
        : field === "balance"
          ? latest
            ? amountAsTyped(latest.balance, currency)
            : ""
          : rate === undefined
            ? ""
            : rateAsTyped(rate);
    return (
      <TypedRow
        label={row.label}
        typed={typed}
        onSave={(text) => {
          if (field === "amount") {
            const parsed = parseAmount(text, currency);
            if ("problem" in parsed) return parsed.problem;
            if (parsed.amount !== item.amount) sync.setAmount(item.id, parsed.amount);
          } else if (field === "balance") {
            const parsed = parseAmount(text, currency, { zero: true });
            if ("problem" in parsed) return parsed.problem;
            if (!latest || latest.balance !== parsed.amount || latest.on !== today) {
              sync.setDebtStatement(item.id, { on: today, balance: parsed.amount });
            }
          } else {
            const parsed = parseRate(text);
            if ("problem" in parsed) return parsed.problem;
            if (parsed.rate !== rate) sync.setDebtStatement(item.id, rateFrom(parsed.rate));
          }
          onDone();
          return null;
        }}
        onCancel={onDone}
      />
    );

    function rateFrom(newRate: number) {
      if (!latest || rate === undefined) {
        return { on: latest?.on ?? today, balance: BigInt(latest?.balance ?? 0), rate: newRate };
      }
      const owed = balanceOn(item, statements, today);
      return { on: today, balance: owed ?? BigInt(latest.balance), rate: newRate };
    }
  }
  return (
    <View style={open ? styles.raised : null}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${row.label}: ${row.value}`}
        accessibilityHint={hintOf(field)}
        aria-expanded={field === "repeat" || field === "paid" ? open : undefined}
        onPress={() => onTap(field)}
        style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
      >
        <RowWords row={row} />
        <Picture picture="next" size={budgetText.document.chevron} colour={colours.outline} />
      </Pressable>
      {field === "repeat" ? (
        <Lifted shown={open} from="below" style={styles.menu}>
          <LiftedMenu label="How often">
            {howOftenChoices.map((choice) => {
              const chosen = howOftenOf(item.repeat) === choice.label;
              return (
                <LiftedMenuItem
                  key={choice.label}
                  title={choice.label}
                  mark={chosen ? { picture: "chosen" } : { text: "" }}
                  highlighted={chosen}
                  onPress={() => {
                    onDone();
                    if (!chosen) sync.setBudgetRepeat(item.id, choice.rule(item.date || today));
                  }}
                />
              );
            })}
          </LiftedMenu>
        </Lifted>
      ) : null}
      {field === "paid" ? (
        <Lifted shown={open} from="below" style={styles.menu}>
          <LiftedMenu label="Paid">
            {[true, false].map((byHand) => {
              const chosen = item.paidByHand === byHand;
              return (
                <LiftedMenuItem
                  key={byHand ? "hand" : "automatically"}
                  title={byHand ? "By hand" : "Automatically"}
                  mark={chosen ? { picture: "chosen" } : { text: "" }}
                  highlighted={chosen}
                  onPress={() => {
                    onDone();
                    if (!chosen) sync.setPaidByHand(item.id, byHand);
                  }}
                />
              );
            })}
          </LiftedMenu>
        </Lifted>
      ) : null}
    </View>
  );
}

function hintOf(field: BudgetField): string {
  switch (field) {
    case "amount":
    case "balance":
    case "rate":
      return "Changes it here";
    case "repeat":
      return "Asks how often it comes";
    case "date":
      return "Opens a month to pick the day";
    case "paid":
      return "Asks who pays it";
  }
}

/** A line that's only read: its label and its value, in red when it's an alert. */
function PrintedRow({ row, chevron }: { row: BudgetRow; chevron: boolean }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
      <RowWords row={row} worked />
      {chevron ? null : <View style={styles.noChevron} />}
    </View>
  );
}

function RowWords({ row, worked = false }: { row: BudgetRow; worked?: boolean }) {
  const look = row.unset ? unsetLook : worked ? workedLook : valueLook;
  return (
    <>
      <Text style={labelLook}>{row.label}</Text>
      <Text style={[styles.value, look, row.alert ? styles.alert : null]}>{row.value}</Text>
    </>
  );
}

/** A line being changed: its label and a field holding what it says as typed, saved at Return or
 *  as the field is left, unless `onSave` gives a reason it can't be, which shows under it. */
function TypedRow({
  label,
  typed,
  onSave,
  onCancel,
}: {
  label: string;
  typed: string;
  onSave: (text: string) => string | null;
  onCancel: () => void;
}) {
  const [text, setText] = useState(typed);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    if (text.trim() === "") {
      onCancel();
      return;
    }
    setProblem(onSave(text));
  };
  return (
    <View style={styles.typedRow}>
      <Text style={labelLook}>{label}</Text>
      <Field
        label={label}
        labelHidden
        value={text}
        onChangeText={(next) => {
          setText(next);
          setProblem(null);
        }}
        autoFocus
        keyboardType="decimal-pad"
        returnKeyType="done"
        selectTextOnFocus
        onSubmitEditing={save}
        onBlur={save}
        problem={problem}
        style={styles.value}
      />
    </View>
  );
}

function KindMenu({
  kind,
  onChoose,
}: {
  kind: BudgetKindName;
  onChoose: (kind: BudgetKindName) => void;
}) {
  return (
    <LiftedMenu label="What kind of item it is">
      {budgetKinds.map((each) => (
        <LiftedMenuItem
          key={each}
          title={kindName(each)}
          mark={each === kind ? { picture: "chosen" } : { text: "" }}
          highlighted={each === kind}
          onPress={() => onChoose(each)}
        />
      ))}
    </LiftedMenu>
  );
}

const noCounts = new Map<string, { tasks: number; events: number }>();

/** A sheet holding a month to pick when the item is next due from. */
function DueSheet({
  item,
  due,
  today,
  onClose,
  onPick,
}: {
  item: Item;
  due: string;
  today: string;
  onClose: () => void;
  onPick: (date: string) => void;
}) {
  return (
    <Sheet label={`When “${item.title}” is next due`} besideCloses onClose={onClose}>
      <SheetHeading title="Next due" label onClose={onClose} />
      <SheetBody>
        <MonthPicker picked={due || today} today={today} counts={noCounts} onPick={onPick} />
      </SheetBody>
    </Sheet>
  );
}

/** A card that sets a Debt's balance, the day it was true and its yearly rate at once, as a
 *  lender's statement gives them, replacing what was there from that day. */
function StatementCard({
  onHeight,
  item,
  fields,
  currency,
  today,
  statements,
  sync,
  onClose,
}: {
  onHeight: (height: number) => void;
  item: Item;
  fields: BudgetItemFields;
  currency: string;
  today: string;
  statements: ReturnType<typeof statementsOf>;
  sync: HouseholdSync;
  onClose: () => void;
}) {
  const owed = balanceOn(fields, statements, today);
  const rate = latestRate(statements, today);
  const [balance, setBalance] = useState(owed === null ? "" : amountAsTyped(owed, currency));
  const [on, setOn] = useState(today);
  const [picking, setPicking] = useState(false);
  const [typedRate, setTypedRate] = useState(rate === undefined ? "" : rateAsTyped(rate));
  const [problems, setProblems] = useState<{ balance?: string; rate?: string }>({});
  const set = () => {
    const parsedBalance = parseAmount(balance, currency, { zero: true });
    const parsedRate = typedRate.trim() === "" ? null : parseRate(typedRate);
    const found = {
      balance: "problem" in parsedBalance ? parsedBalance.problem : undefined,
      rate: parsedRate && "problem" in parsedRate ? parsedRate.problem : undefined,
    };
    setProblems(found);
    if ("problem" in parsedBalance || (parsedRate && "problem" in parsedRate)) return;
    sync.setDebtStatement(item.id, {
      on,
      balance: parsedBalance.amount,
      ...(parsedRate ? { rate: parsedRate.rate } : {}),
    });
    onClose();
  };
  const day = describeDue(on, today);
  return (
    <View
      role="group"
      aria-label="From a statement"
      style={styles.card}
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
    >
      <Text style={cardTitle}>From a statement</Text>
      <View style={styles.cardFields}>
        <Field
          label="Balance"
          value={balance}
          onChangeText={setBalance}
          keyboardType="decimal-pad"
          problem={problems.balance ?? null}
          style={styles.cardField}
        />
        <View style={styles.cardField}>
          <Text style={text.label} aria-hidden>
            On
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`On ${day}`}
            accessibilityHint="Asks for the day"
            aria-expanded={picking}
            onPress={() => setPicking((was) => !was)}
            style={({ pressed }) => [
              styles.dayField,
              picking ? styles.dayPicking : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={text.entry} numberOfLines={1}>
              {day}
            </Text>
          </Pressable>
        </View>
        <Field
          label="Yearly rate"
          value={typedRate}
          onChangeText={setTypedRate}
          keyboardType="decimal-pad"
          placeholder="As before"
          problem={problems.rate ?? null}
          style={styles.cardField}
        />
      </View>
      {picking ? (
        <MonthPicker
          picked={on}
          today={today}
          counts={noCounts}
          onPick={(date) => {
            setOn(date);
            setPicking(false);
          }}
        />
      ) : null}
      <View style={styles.buttons}>
        <Button title="Cancel" small onPress={onClose} />
        <Button title="Set it" small look="ink" onPress={set} />
      </View>
    </View>
  );
}

/** The budget item's description: the lines under it, typed in place as a task's document's are,
 *  saved as typing pauses or the caret leaves a line. */
function Description({
  item,
  budget,
  sync,
  editable,
}: {
  item: Item;
  budget: BudgetState;
  sync: HouseholdSync;
  editable: boolean;
}) {
  const spaceId = budget.space.id;
  const stored = useMemo(
    () => itemLines(item.id, budget.listLines.values()),
    [item.id, budget.listLines],
  );
  const [waiting, setWaiting] = useState<readonly WaitingLine[]>([]);
  const [blank] = useState<Line>(() => ({ id: newId(), kind: "paragraph", depth: 0, text: "" }));
  const shown = withWaiting(stored, waiting);
  const lines = shown.length > 0 ? shown : [blank];
  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const line = sync.getState().budget?.listLines.get(lineId);
        if (line && line.markdown !== typed) {
          sync.editList(spaceId, [{ kind: "editLine", lineId, markdown: typed }]);
        }
      }),
    [sync, spaceId],
  );
  useEffect(() => () => drafts.flush(), [drafts]);
  const write = (next: readonly Line[]) => {
    drafts.dropAll();
    const now = sync.getState().budget?.listLines ?? budget.listLines;
    const written = writeItemLines(item.id, now.values(), next);
    sync.editList(spaceId, written.edits);
    setWaiting(written.waiting);
  };
  const place: LinePlace = {
    rules: itemLineRules,
    lines,
    editable,
    write,
    type: (line) => {
      if (!budget.listLines.has(line.id)) {
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, markdownOf(line));
    },
    behind: (line) => {
      if (drafts.waits(line.id)) return false;
      const was = budget.listLines.get(line.id);
      return was !== undefined && was.markdown !== markdownOf(line);
    },
    leave: (lineId) => {
      drafts.leave(lineId);
      setWaiting((were) => {
        const still = were.filter(({ line }) => line.id !== lineId);
        return still.length === were.length ? were : still;
      });
    },
    opens: () => false,
    finish: () => {
      drafts.flush();
      typing.stop();
    },
  };
  const typing = useLineTyping(place);
  return (
    <View style={styles.description}>
      <LineEditor
        typing={typing}
        handwriting
        looks={documentLooks}
        editable={editable}
        placeholder="Add a description"
      />
    </View>
  );
}

const head = documents.head;
const titleLook = textStyle(head.title);
const phoneTitle = {
  fontSize: head.phoneTitle,
  lineHeight: Math.round(head.phoneTitle * head.title.lineHeight),
};
const lineLook = textStyle(head.line);
const look = budgetText.document;
const nameLook = textStyle(look.name);
const labelLook = { ...textStyle(look.label.look), width: look.label.width };
const valueLook = { ...textStyle(look.value), fontVariant: ["tabular-nums" as const] };
const workedLook = { ...textStyle(look.worked), fontVariant: ["tabular-nums" as const] };
const unsetLook = textStyle(look.unset);
const cardTitle = textStyle(look.statement.title);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { paddingBottom: documents.below },
  raised: { zIndex: 1 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: head.gap },
  titles: { flex: 1, minWidth: 0, gap: head.lines },
  secondLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sizes.spaceTab.gap,
  },
  kind: { flexDirection: "row", alignItems: "center", gap: sizes.spaceTab.gap },
  swatch: { transform: [{ scale: sizes.spaceTab.height / budgetText.kind.swatch }] },
  space: { flexDirection: "row", alignItems: "center", gap: sizes.spaceTab.gap },
  close: { marginTop: -head.close.over, marginRight: -head.close.beyond },
  menu: { position: "absolute", top: "100%", left: 0 },
  content: { flexGrow: 1 },
  description: { paddingBottom: spacing.extraSmall },
  section: { marginTop: look.above },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: look.nameRow,
    paddingBottom: look.below,
    borderBottomWidth: lineWidths.hairline,
    borderBottomColor: colours.outline,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: look.gap,
    minHeight: look.row,
    borderBottomWidth: lineWidths.hairline,
    borderBottomColor: colours.rule,
  },
  typedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: look.gap,
    minHeight: look.row,
  },
  pressed: { backgroundColor: colours.picked },
  value: { flex: 1, minWidth: 0 },
  alert: { color: colours.red },
  noChevron: { width: look.chevron },
  nothing: { ...unsetLook, paddingVertical: spacing.small },
  statement: {
    position: "absolute",
    top: "100%",
    right: 0,
    width: look.statement.width,
    maxWidth: "100%",
  },
  statementPhone: { left: 0, width: undefined },
  card: {
    gap: spacing.medium,
    padding: spacing.medium,
    backgroundColor: colours.sticker,
    borderRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
  },
  cardFields: { flexDirection: "row", gap: spacing.small },
  cardField: { flex: 1, minWidth: 0, gap: spacing.extraSmall },
  dayField: {
    height: sizes.touchTarget,
    justifyContent: "center",
    borderBottomColor: colours.outline,
    borderBottomWidth: lineWidths.stroke,
  },
  dayPicking: { borderBottomColor: colours.black, borderBottomWidth: lineWidths.writing },
  buttons: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.small },
});
