import {
  type BudgetKindName,
  budgetKindName,
  budgetKindNamed,
  budgetKinds,
  type DebtStatementOn,
  newId,
  parseRepeat,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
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
import { Question } from "../shell/question";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { documentLooks } from "../tasks/document-looks";
import { type WaitingLine, withWaiting } from "../tasks/list-document";
import { ListOnLane, useListLive } from "../tasks/list-live";
import { usePullAtTop } from "../tasks/pull-at-top";
import { BlockDrafts } from "../text/block-drafts";
import { HandleRoom } from "../text/handle-room";
import { markdownOf } from "../text/line-blocks";
import { LineEditor } from "../text/line-editor";
import { type LinePlace, useLineTyping } from "../text/line-typing";
import type { Line } from "../text/lines";
import { itemLineRules, itemLines, writeItemLines } from "./budget-document";
import type { BudgetEditor } from "./budget-editing";
import {
  amountAsTyped,
  askDeleting,
  type BudgetField,
  type BudgetItemFields,
  type BudgetRow,
  type BudgetRows,
  balanceOn,
  debtRows,
  describeDue,
  howOftenChoices,
  howOftenOf,
  lastStatement,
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
import { DraftedFigure } from "./drafted-figure";
import type { DraftMark } from "./drafts";
import { KindSwatch } from "./kind-swatch";
import { budgetNow } from "./open-draft";
import { useBudgetEditor, useLayerDrafted } from "./use-open-draft";

type Changing =
  | { readonly what: "amount" | "balance" | "rate" | "repeat" | "paid" | "kind" }
  | { readonly what: "date" | "statement" };

/** A budget item opened as its document, in a layer: its name and kind, its description, then each
 *  field, changed in place, and for a Debt what Foyer works out. In front of the Budget's view with
 *  a draft open, it's the draft's, marked against the plan, and changes go to the draft. */
export function BudgetItemDocument({ item }: { item: Item }) {
  const { state, sync } = useHousehold();
  const drafted = useLayerDrafted();
  const editor = useBudgetEditor(drafted);
  const close = useCloseLayer();
  const handle = useLayerHandle();
  const today = useToday();
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const atTop = useRef(true);
  const pull = usePullAtTop(handle, atTop);
  const [changing, setChanging] = useState<Changing | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const [deleting, setDeleting] = useState<DebtStatementOn | null>(null);
  const { budget } = state;
  const shown = drafted ?? budget;
  const kind = budgetKindName(item.budgetKind);
  const currency = budget?.space.currency ?? "";
  const statements = useMemo(
    () => statementsOf(item.id, shown?.debtStatements.values() ?? []),
    [item.id, shown?.debtStatements],
  );
  const mark = drafted?.marks.get(item.id) ?? null;
  const planned = mark === "changed" ? drafted?.plan.items.get(item.id) : undefined;
  const planStatements = useMemo(
    () => statementsOf(item.id, drafted?.plan.debtStatements.values() ?? []),
    [item.id, drafted?.plan.debtStatements],
  );
  if (!kind || !editor) return null;
  const removed = mark === "removed";
  const last = lastStatement(statements);
  const deletable = last && editor.deletesStatement(last.id) ? last : null;

  const fields: BudgetItemFields = {
    kind,
    amount: item.amount,
    repeat: item.repeat,
    date: item.date,
    paidByHand: item.paidByHand,
  };
  const payment = paymentRows(fields, currency, today);
  const debt = kind === "debt" ? debtRows(fields, statements, currency, today) : null;
  const plannedKind = planned ? budgetKindName(planned.budgetKind) : null;
  const planFields: BudgetItemFields | null =
    planned && plannedKind
      ? {
          kind: plannedKind,
          amount: planned.amount,
          repeat: planned.repeat,
          date: planned.date,
          paidByHand: planned.paidByHand,
        }
      : null;
  const planValues = new Map<string, string>();
  if (planFields) {
    const planDebt =
      plannedKind === "debt" ? debtRows(planFields, planStatements, currency, today) : null;
    const rows = [
      paymentRows(planFields, currency, today),
      ...(planDebt ? [planDebt.balance] : []),
    ];
    for (const row of rows.flatMap((section) => section.rows)) planValues.set(row.label, row.value);
  }
  const wasOf = (row: BudgetRow) => {
    const was = planValues.get(row.label);
    return was === undefined || was === row.value ? null : was;
  };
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
      {section.rows.map((row) =>
        removed ? (
          <PrintedRow key={row.label} row={row} chevron={false} />
        ) : (
          <RowOf
            key={row.label}
            row={row}
            was={wasOf(row)}
            added={mark === "added"}
            item={item}
            currency={currency}
            changing={changing}
            today={today}
            statements={statements}
            editor={editor}
            onTap={(field) =>
              field === "rate" && statements.length === 0
                ? setChanging({ what: "statement" })
                : field === "date"
                  ? setChanging({ what: "date" })
                  : toggle(field)
            }
            onDone={done}
          />
        ),
      )}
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
            <Text
              role="heading"
              aria-level={1}
              style={[
                titleLook,
                phone ? phoneTitle : null,
                removed ? styles.takenOut : null,
                mark === "added" || (planned && planned.title !== item.title)
                  ? styles.drafted
                  : null,
              ]}
            >
              {item.title}
            </Text>
            <View style={styles.secondLine}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${kindName(kind)}, in Budget`}
                accessibilityHint="Asks what kind of item it is"
                aria-expanded={changing?.what === "kind"}
                disabled={removed}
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
                  editor.setKind(item.id, budgetKindNamed(chosen), dated ? today : "");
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
          {drafted ? (
            <DraftNote
              name={drafted.draft.name}
              mark={mark}
              onKeep={() => sync.undoDraftChange(drafted.draft.id, item.id)}
            />
          ) : null}
          {shown ? (
            <HandleRoom value={across}>
              <Description
                item={item}
                listLines={shown.listLines}
                state={state}
                sync={sync}
                editor={editor}
                editable={state.status === "up-to-date" && !removed}
              />
            </HandleRoom>
          ) : null}
          {rowsOf(payment)}
          {debt ? (
            <>
              {rowsOf(
                debt.balance,
                removed ? null : (
                  <Button
                    title="Set from a statement"
                    small
                    aria-expanded={changing?.what === "statement"}
                    onPress={tapped(() => toggle("statement"))}
                  />
                ),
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
                    editor={editor}
                    onClose={done}
                    onDelete={
                      deletable
                        ? () => {
                            done();
                            setDeleting(deletable);
                          }
                        : null
                    }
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
            editor.setDate(
              item.id,
              date,
              twice ? { frequency: "monthly", interval: 1, on: twiceAMonth(date) } : undefined,
            );
          }}
        />
      ) : null}
      {deleting ? (
        <Question
          {...askDeleting(statements, deleting, currency, today, drafted?.draft.name ?? null)}
          keep={{ title: "Cancel", onPress: () => setDeleting(null) }}
          go={{
            title: "Delete",
            onPress: () => {
              setDeleting(null);
              editor.deleteStatement(item.id, deleting.id);
            },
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

function RowOf({
  row,
  was,
  added,
  item,
  currency,
  changing,
  today,
  statements,
  editor,
  onTap,
  onDone,
}: {
  row: BudgetRow;
  was: string | null;
  added: boolean;
  item: Item;
  currency: string;
  changing: Changing | null;
  today: string;
  statements: ReturnType<typeof statementsOf>;
  editor: BudgetEditor;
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
            if (parsed.amount !== item.amount) editor.setAmount(item.id, parsed.amount);
          } else if (field === "balance") {
            const parsed = parseAmount(text, currency, { zero: true });
            if ("problem" in parsed) return parsed.problem;
            if (!latest || latest.balance !== parsed.amount || latest.on !== today) {
              editor.setStatement(item.id, { on: today, balance: parsed.amount });
            }
          } else {
            const parsed = parseRate(text);
            if ("problem" in parsed) return parsed.problem;
            if (parsed.rate !== rate) editor.setStatement(item.id, rateFrom(parsed.rate));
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
        accessibilityLabel={`${row.label}: ${row.value}${was === null ? "" : `, ${was} in the plan`}`}
        accessibilityHint={hintOf(field)}
        aria-expanded={field === "repeat" || field === "paid" ? open : undefined}
        onPress={() => onTap(field)}
        style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
      >
        <RowWords row={row} was={was} added={added} />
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
                    if (!chosen) editor.setRepeat(item.id, choice.rule(item.date || today));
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
                    if (!chosen) editor.setPaidByHand(item.id, byHand, today);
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

function PrintedRow({ row, chevron }: { row: BudgetRow; chevron: boolean }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
      <RowWords row={row} worked />
      {chevron ? null : <View style={styles.noChevron} />}
    </View>
  );
}

function RowWords({
  row,
  worked = false,
  was = null,
  added = false,
}: {
  row: BudgetRow;
  worked?: boolean;
  was?: string | null;
  added?: boolean;
}) {
  const look = row.unset ? unsetLook : worked ? workedLook : valueLook;
  return (
    <>
      <Text style={labelLook}>{row.label}</Text>
      <Text style={[styles.value, look, row.alert ? styles.alert : null]}>
        <DraftedFigure figure={row.value} was={was} added={added && !row.unset} />
      </Text>
    </>
  );
}

function DraftNote({
  name,
  mark,
  onKeep,
}: {
  name: string;
  mark: DraftMark | null;
  onKeep: () => void;
}) {
  const said =
    mark === "removed"
      ? `“${name}” takes it out of the plan.`
      : mark === "added"
        ? `“${name}” adds it to the plan.`
        : `Changes here go to the draft “${name}”.`;
  return (
    <View style={styles.draftNote}>
      <Picture picture="pen" size={budgetText.draft.bar.pen} colour={budgetText.draft.ink} />
      <Text style={[text.message, styles.draftSaid]}>{said}</Text>
      {mark === "removed" ? <Button title="Keep it" small onPress={onKeep} /> : null}
    </View>
  );
}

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

function StatementCard({
  onHeight,
  item,
  fields,
  currency,
  today,
  statements,
  editor,
  onClose,
  onDelete,
}: {
  onHeight: (height: number) => void;
  item: Item;
  fields: BudgetItemFields;
  currency: string;
  today: string;
  statements: ReturnType<typeof statementsOf>;
  editor: BudgetEditor;
  onClose: () => void;
  onDelete: (() => void) | null;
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
    editor.setStatement(item.id, {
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
        {onDelete ? (
          <>
            <Button title="Delete last statement" small look="quiet" onPress={onDelete} />
            <View style={styles.fill} />
          </>
        ) : null}
        <Button title="Cancel" small onPress={onClose} />
        <Button title="Set it" small look="ink" onPress={set} />
      </View>
    </View>
  );
}

function Description({
  item,
  listLines,
  state,
  sync,
  editor,
  editable,
}: {
  item: Item;
  listLines: ReadonlyMap<string, ListLine>;
  state: SyncState;
  sync: HouseholdSync;
  editor: BudgetEditor;
  editable: boolean;
}) {
  const live = useListLive(item.spaceId, state, sync, editor.drafted === null);
  const latest = useRef(editor);
  latest.current = editor;
  const stored = useMemo(() => itemLines(item.id, listLines.values()), [item.id, listLines]);
  const [waiting, setWaiting] = useState<readonly WaitingLine[]>([]);
  const [blank] = useState<Line>(() => ({ id: newId(), kind: "paragraph", depth: 0, text: "" }));
  const shown = withWaiting(stored, waiting);
  const lines = shown.length > 0 ? shown : [blank];
  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const line = budgetNow(sync.getState().budget, latest.current)?.listLines.get(lineId);
        if (line && line.markdown !== typed) {
          latest.current.editList([{ kind: "editLine", lineId, markdown: typed }]);
        }
      }),
    [sync],
  );
  useEffect(() => () => drafts.flush(), [drafts]);
  const write = (next: readonly Line[]) => {
    drafts.dropAll();
    const now = budgetNow(sync.getState().budget, editor)?.listLines ?? listLines;
    const written = writeItemLines(item.id, now.values(), next);
    editor.editList(written.edits);
    setWaiting(written.waiting);
  };
  const place: LinePlace = {
    rules: itemLineRules,
    lines,
    editable,
    held: live.held,
    write,
    type: (line) => {
      if (!listLines.has(line.id)) {
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, markdownOf(line));
      live.typed(line);
    },
    selected: live.selected,
    behind: (line) => {
      if (drafts.waits(line.id)) return false;
      const was = listLines.get(line.id);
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
      <ListOnLane live={live} typing={typing} state={state} sync={sync} editable={editable} />
      <LineEditor
        typing={typing}
        handwriting
        looks={documentLooks}
        editable={editable}
        writers={live.writers}
        live={live.live}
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
  takenOut: {
    color: budgetText.draft.out,
    textDecorationLine: "line-through",
    textDecorationColor: budgetText.draft.ink,
  },
  drafted: { color: budgetText.draft.ink },
  draftNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingTop: spacing.small,
    paddingBottom: spacing.medium,
  },
  draftSaid: { flex: 1 },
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
