import {
  type BudgetKindName,
  budgetKindNamed,
  budgetKinds,
  canBePaidByHand,
  hasDueDate,
  limitItemDescription,
  limitItemTitle,
  type RepeatRule,
} from "@foyer/shared";
import { type ComponentRef, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  type TextInput,
  type TextInputKeyPressEvent,
  View,
} from "react-native";
import { currencySymbol, describeAmount } from "../budget/bills";
import { budgetDocument, kindNames, positionAfter } from "../budget/budget-document";
import { describeDue, describeRate, parseAmount, parseRate } from "../budget/budget-item";
import { KindSwatch } from "../budget/kind-swatch";
import { Button, Chip, PictureButton, SendButton } from "../design/buttons";
import { Field } from "../design/field";
import { Picture } from "../design/pictures";
import { text, textState, unseen, useLayout } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import type { CaptureStart } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { Sheet } from "../shell/sheets";
import { useToday } from "../shell/today";
import type { BudgetState } from "../sync/household-sync";
import {
  addedToKind,
  comingApart,
  everyMonth,
  type HowOftenOffer,
  howOftenChip,
  howOftenOffers,
  monthlyLine,
  offerOfRule,
  ruleOnNewDay,
} from "./budget-capture-start";
import { FadeIn, type KindChoice, KindsMenu, withCommand } from "./capture-parts";
import { chipDay } from "./capture-start";
import { MonthPicker } from "./month-picker";

type Opened = "kinds" | "often" | "due" | "balance";

type Added = { itemId: string; said: string };

type Balance = { balance: string; rate: string };

const noBalance: Balance = { balance: "", rate: "" };

const noCounts = new Map<string, { tasks: number; events: number }>();

const kindChoices: readonly KindChoice<BudgetKindName>[] = budgetKinds.map((kind) => ({
  kind,
  title: kindNames[kind],
  mark: <KindSwatch kind={kind} size={sizes.captureSheet.swatch} />,
}));

let lastKind: BudgetKindName = "expense";

/** The capture in the Budget space, which adds budget items: a kind, the item's name, its amount in
 *  a box at the line's end and a send button, as Return in the amount, or held, as ⌘Return, to add
 *  and open. Return in the name moves to the amount. Chips say how often it comes, when it's next
 *  due, who pays it and a debt's balance, as its kind has them; once added, a line says which kind
 *  it went in, with Open and Undo, and the kind and chips stay for the next. */
export function BudgetCapture({
  start,
  budget,
  onClose,
}: {
  start: CaptureStart;
  budget: BudgetState;
  onClose: () => void;
}) {
  const { sync } = useHousehold();
  const openItem = useOpenItem();
  const today = useToday();
  const { wide } = useLayout();
  const [kind, setKind] = useState<BudgetKindName>(start.budget?.kind ?? lastKind);
  const [after, setAfter] = useState(start.budget ?? null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [rule, setRule] = useState<RepeatRule>(everyMonth);
  const [due, setDue] = useState(today);
  const [byHand, setByHand] = useState(true);
  const [balance, setBalance] = useState<Balance>(noBalance);
  const [balanceProblems, setBalanceProblems] = useState<{ balance?: string; rate?: string }>({});
  const [description, setDescription] = useState("");
  const [details, setDetails] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const [sentAny, setSentAny] = useState(false);
  const nameLine = useRef<ComponentRef<typeof TextInput>>(null);
  const amountLine = useRef<ComponentRef<typeof TextInput>>(null);
  const detailsLine = useRef<ComponentRef<typeof TextInput>>(null);
  const currency = budget.space.currency;
  const symbol = currencySymbol(currency);
  const sections = useMemo(
    () => budgetDocument(budget.items.values(), budget.listLines.values()).sections,
    [budget.items, budget.listLines],
  );

  const parsed = amount.trim() === "" ? null : parseAmount(amount, currency);
  const cents = parsed && "amount" in parsed ? parsed.amount : null;
  const amountProblem = parsed && "problem" in parsed ? parsed.problem : null;
  const titleProblem = sync.titleProblem(title);
  const ready = title.trim() !== "" && titleProblem === null && cents !== null;
  const dated = hasDueDate(kind);
  const paid = canBePaidByHand(kind);
  const repeats = kind !== "budget";
  const comes = repeats ? rule : everyMonth;
  const monthly = cents === null ? null : monthlyLine(cents, comes, currency);
  const balanceSaid = describeBalance(balance, currency);
  const shows = title !== "" || amount !== "" || sentAny || details || description !== "";

  const focusName = () => nameLine.current?.focus();
  const toggle = (which: Opened) => setOpened(opened === which ? null : which);
  const togglePanel = (which: "often" | "due") => {
    if (opened === which) {
      setOpened(null);
      focusName();
      return;
    }
    setOpened(which);
    if (wide) return;
    nameLine.current?.blur();
    amountLine.current?.blur();
    detailsLine.current?.blur();
    Keyboard.dismiss();
  };
  const closePanelOnPhone = () => {
    if (!wide && (opened === "often" || opened === "due")) setOpened(null);
  };

  const add = (opens = false): string | null => {
    if (!ready || cents === null) return null;
    const statement = kind === "debt" ? statementOf(balance, currency, today) : null;
    if (statement && "problems" in statement) {
      setBalanceProblems(statement.problems);
      setOpened("balance");
      return null;
    }
    const section = sections.find((each) => each.kind === kind);
    const position = after && after.kind === kind && section && positionAfter(section, after.after);
    const itemId = sync.addBudgetItem(budget.space.id, title, {
      budgetKind: budgetKindNamed(kind),
      amount: cents,
      repeat: comes,
      date: due,
      paidByHand: byHand,
      words: description,
      ...(position ? { position } : {}),
      ...(statement ? { statement } : {}),
    });
    lastKind = kind;
    setAfter(position ? { kind, after: itemId } : null);
    setAdded({ itemId, said: addedToKind(title, kind) });
    setSentAny(true);
    setTitle("");
    setAmount("");
    setDescription("");
    setDetails(false);
    setBalance(noBalance);
    setBalanceProblems({});
    setOpened(null);
    if (!opens) focusName();
    return itemId;
  };
  const open = (itemId: string) => {
    onClose();
    openItem(itemId);
  };
  const addAndOpen = () => {
    const itemId = add(true);
    if (itemId) open(itemId);
  };
  const undo = () => {
    if (!added) return;
    sync.deleteTasks([added.itemId]);
    if (after?.after === added.itemId) setAfter(null);
    setAdded(null);
    focusName();
  };
  const keyPressed = (event: TextInputKeyPressEvent) => {
    const { key } = event.nativeEvent;
    if (key === "Enter" && withCommand(event.nativeEvent)) {
      event.preventDefault();
      addAndOpen();
      return;
    }
    if (key !== "Escape") return;
    if (opened) setOpened(null);
    else onClose();
  };
  const choose = (chosen: BudgetKindName) => {
    setOpened(null);
    setKind(chosen);
    focusName();
  };

  const offers = howOftenOffers(due, rule);
  const often = (
    <HowOften
      offers={offers}
      rule={rule}
      onChange={(changed) => setRule(changed)}
      onChosen={() => {
        setOpened(null);
        focusName();
      }}
    />
  );
  const month = (
    <MonthPicker
      picked={due}
      today={today}
      counts={noCounts}
      onPick={(date) => {
        setDue(date);
        setRule(ruleOnNewDay(rule, date));
        setOpened(null);
        focusName();
      }}
    />
  );
  const panel = opened === "often" ? often : opened === "due" ? month : null;

  return (
    <Sheet
      label="Capture"
      width="capture"
      besideCloses
      onClose={onClose}
      above={
        opened === "kinds" ? (
          <KindsMenu kinds={kindChoices} chosen={kind} onChoose={choose} />
        ) : null
      }
      below={panel && !wide ? <View style={styles.below}>{panel}</View> : null}
    >
      <View style={styles.capture}>
        <View style={styles.line}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Kind: ${kindNames[kind]}`}
            aria-expanded={opened === "kinds"}
            onPress={() => toggle("kinds")}
            style={[styles.kind, opened === "kinds" ? styles.kindOpen : null]}
          >
            <KindSwatch kind={kind} size={sizes.captureSheet.swatch} />
            <View style={styles.chevron}>
              <Picture
                picture="down"
                size={sizes.captureSheet.kind.chevron}
                colour={colours.faint}
              />
            </View>
          </Pressable>
          <Field
            ref={nameLine}
            label="Name"
            labelHidden
            plain
            look="capture"
            style={styles.title}
            value={title}
            onChangeText={(typed) => {
              setTitle(limitItemTitle(typed.replace(/[\r\n]+/g, " ")));
              setAdded(null);
            }}
            onKeyPress={keyPressed}
            onFocus={closePanelOnPhone}
            onSubmitEditing={() => amountLine.current?.focus()}
            submitBehavior="submit"
            blurOnSubmit={false}
            returnKeyType="next"
            autoFocus
            placeholder="Name"
          />
          <View style={styles.amount}>
            <Text aria-hidden style={[text.amount, styles.sizer]} numberOfLines={1}>
              {withSymbol(amount === "" ? "0" : amount, symbol)}
            </Text>
            <View style={styles.amountLine}>
              {symbol?.before ? (
                <Text aria-hidden style={[text.amount, amount === "" ? textState.off : null]}>
                  {symbol.symbol}
                </Text>
              ) : null}
              <Field
                ref={amountLine}
                label="Amount"
                labelHidden
                plain
                look="amount"
                style={styles.amountField}
                value={amount}
                onChangeText={(typed) => {
                  setAmount(typed.replace(/[\r\n]+/g, ""));
                  setAdded(null);
                }}
                onKeyPress={keyPressed}
                onFocus={closePanelOnPhone}
                onSubmitEditing={() => add()}
                submitBehavior="submit"
                blurOnSubmit={false}
                keyboardType="decimal-pad"
                returnKeyType="done"
                textAlign="right"
                placeholder="0"
              />
              {symbol && !symbol.before ? (
                <Text aria-hidden style={[text.amount, amount === "" ? textState.off : null]}>
                  {symbol.symbol}
                </Text>
              ) : null}
            </View>
          </View>
          <SendButton
            label="Add"
            disabled={!ready}
            onPress={() => add()}
            held={{ label: "Add and open", onHold: addAndOpen }}
          />
        </View>
        {details ? (
          <Field
            ref={detailsLine}
            label="Details"
            labelHidden
            plain
            look="note"
            style={styles.details}
            value={description}
            onChangeText={(typed) => setDescription(limitItemDescription(typed))}
            onKeyPress={keyPressed}
            onFocus={closePanelOnPhone}
            onSubmitEditing={() => add()}
            submitBehavior="submit"
            blurOnSubmit={false}
            placeholder="Details"
          />
        ) : null}
        {shows ? (
          <View style={styles.chips}>
            {repeats ? (
              <FadeIn>
                <Chip
                  title={howOftenChip(rule)}
                  label={`How often: ${howOftenChip(rule)}`}
                  picture="repeat"
                  expanded={opened === "often"}
                  onPress={() => togglePanel("often")}
                />
              </FadeIn>
            ) : null}
            {dated ? (
              <FadeIn>
                <Chip
                  title={chipDay(due, today)}
                  label={`Next due: ${describeDue(due, today)}`}
                  picture="calendar"
                  expanded={opened === "due"}
                  onPress={() => togglePanel("due")}
                />
              </FadeIn>
            ) : null}
            {paid ? (
              <FadeIn>
                <Chip
                  title={byHand ? "By hand" : "Automatic"}
                  label={`Paid: ${byHand ? "by hand" : "automatically"}. Tap for ${byHand ? "automatically" : "by hand"}`}
                  picture={byHand ? "task" : "automatic"}
                  onPress={() => setByHand(!byHand)}
                />
              </FadeIn>
            ) : null}
            {kind === "debt" ? (
              <FadeIn>
                <Chip
                  title={balanceSaid ?? "Balance"}
                  label={`Balance: ${balanceSaid ?? "not set"}`}
                  picture="balance"
                  faint={balanceSaid === null}
                  expanded={opened === "balance"}
                  onPress={() => toggle("balance")}
                />
              </FadeIn>
            ) : null}
            <FadeIn>
              <PictureButton
                label="Details"
                picture="details"
                small
                expanded={details}
                onPress={() => {
                  setDetails(!details);
                  if (!details) setTimeout(() => detailsLine.current?.focus());
                }}
              />
            </FadeIn>
            {monthly ? (
              <Text style={[text.detail, styles.monthly]} numberOfLines={1}>
                {monthly}
              </Text>
            ) : null}
          </View>
        ) : null}
        {opened === "balance" && kind === "debt" ? (
          <View style={[styles.inline, styles.balance]} role="group" aria-label="Balance">
            <Field
              label="Balance"
              value={balance.balance}
              onChangeText={(typed) => {
                setBalance({ ...balance, balance: typed });
                setBalanceProblems({ ...balanceProblems, balance: undefined });
              }}
              onKeyPress={keyPressed}
              keyboardType="decimal-pad"
              placeholder={withSymbol("0", symbol)}
              autoFocus
              problem={balanceProblems.balance ?? null}
              style={styles.balanceField}
            />
            <Field
              label="Yearly rate"
              value={balance.rate}
              onChangeText={(typed) => {
                setBalance({ ...balance, rate: typed });
                setBalanceProblems({ ...balanceProblems, rate: undefined });
              }}
              onKeyPress={keyPressed}
              keyboardType="decimal-pad"
              placeholder="0%"
              problem={balanceProblems.rate ?? null}
              style={styles.balanceField}
            />
          </View>
        ) : null}
        {panel && wide ? <View style={styles.inline}>{panel}</View> : null}
        {(amountProblem ?? (title.trim() === "" ? null : titleProblem)) ? (
          <Text style={[text.detail, textState.alert]}>{amountProblem ?? titleProblem}</Text>
        ) : null}
        <View style={added ? styles.added : null}>
          <Text
            style={added ? [text.message, styles.said] : unseen}
            role="status"
            accessibilityLiveRegion="polite"
            numberOfLines={1}
          >
            {added?.said ?? ""}
          </Text>
          {added ? (
            <>
              <Button title="Open" look="bare" small onPress={() => open(added.itemId)} />
              <Button title="Undo" look="bare" small onPress={undo} />
            </>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}

/** How often an item comes, in the keyboard's place on a phone: each way worded from its due date,
 *  the one it comes by now ticked, and for every few weeks or months, how many apart, which the
 *  chosen one changes. */
function HowOften({
  offers,
  rule,
  onChange,
  onChosen,
}: {
  offers: readonly HowOftenOffer[];
  rule: RepeatRule;
  onChange: (rule: RepeatRule) => void;
  onChosen: () => void;
}) {
  const chosen = offerOfRule(offers, rule);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="How often">
      {offers.map((offer, index) => {
        const on = index === chosen;
        const apart = on ? offer.apart : undefined;
        const pick = () => {
          onChange(offer.rule);
          if (!offer.apart) onChosen();
        };
        return (
          <View key={offer.apart?.unit ?? offer.label} style={styles.choice}>
            <Pressable
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={`${offer.label}, ${offer.on}`}
              onPress={pick}
              style={({ pressed }) => [styles.choicePart, pressed ? styles.pressed : null]}
            >
              <Text style={[text.pickerDay, on ? textState.chosen : null]} numberOfLines={1}>
                {offer.label}
              </Text>
            </Pressable>
            {apart ? (
              <View style={styles.apart}>
                <PictureButton
                  label={`Fewer ${apart.unit} apart`}
                  picture="previous"
                  small
                  disabled={apart.every <= 2}
                  onPress={() => onChange(comingApart(offer, apart.every - 1))}
                />
                <PictureButton
                  label={`More ${apart.unit} apart`}
                  picture="next"
                  small
                  disabled={apart.every >= apart.most}
                  onPress={() => onChange(comingApart(offer, apart.every + 1))}
                />
              </View>
            ) : null}
            <Pressable
              aria-hidden
              accessible={false}
              tabIndex={-1}
              onPress={pick}
              style={({ pressed }) => [styles.choiceRest, pressed ? styles.pressed : null]}
            >
              <Text style={text.detail} numberOfLines={1}>
                {offer.on}
              </Text>
              <View style={styles.tick}>
                {on ? (
                  <Picture
                    picture="chosen"
                    size={sizes.captureSheet.menu.tick}
                    colour={colours.strong}
                  />
                ) : null}
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function withSymbol(amount: string, symbol: ReturnType<typeof currencySymbol>): string {
  if (!symbol) return amount;
  return symbol.before ? `${symbol.symbol}${amount}` : `${amount}${symbol.symbol}`;
}

/** What the Balance chip says once a balance is typed, such as "$12,000 · 6.9%", or null with none
 *  that can be read yet. */
function describeBalance({ balance, rate }: Balance, currency: string): string | null {
  const owed = balance.trim() === "" ? null : parseAmount(balance, currency, { zero: true });
  if (!owed || "problem" in owed) return null;
  const yearly = rate.trim() === "" ? null : parseRate(rate);
  const said = describeAmount(owed.amount, currency);
  return yearly && "rate" in yearly ? `${said} · ${describeRate(yearly.rate)}` : said;
}

/** The statement a debt is added with, from today, from what was typed for its balance and rate:
 *  none with no balance, or why what was typed can't be one. */
function statementOf(
  { balance, rate }: Balance,
  currency: string,
  today: string,
):
  | { on: string; balance: bigint; rate?: number }
  | { problems: { balance?: string; rate?: string } }
  | null {
  if (balance.trim() === "" && rate.trim() === "") return null;
  const owed = parseAmount(balance.trim() === "" ? "" : balance, currency, { zero: true });
  const yearly = rate.trim() === "" ? null : parseRate(rate);
  if ("problem" in owed || (yearly && "problem" in yearly)) {
    return {
      problems: {
        ...("problem" in owed ? { balance: owed.problem } : {}),
        ...(yearly && "problem" in yearly ? { rate: yearly.problem } : {}),
      },
    };
  }
  return { on: today, balance: owed.amount, ...(yearly ? { rate: yearly.rate } : {}) };
}

const kindInset = sizes.captureSheet.kind.width - sizes.captureSheet.kind.overhang + spacing.small;

const styles = StyleSheet.create({
  capture: {
    gap: spacing.small,
    paddingTop: spacing.medium,
    paddingRight: spacing.medium,
    paddingBottom: spacing.medium,
    paddingLeft: spacing.large,
  },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  kind: {
    width: sizes.captureSheet.kind.width,
    height: sizes.captureSheet.kind.height,
    marginLeft: -sizes.captureSheet.kind.overhang,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.menu,
  },
  kindOpen: { backgroundColor: colours.surface },
  chevron: { position: "absolute", right: 0, bottom: spacing.extraSmall },
  title: { flex: 1, minWidth: 0 },
  amount: {
    minWidth: sizes.captureSheet.amount.least,
    height: sizes.captureSheet.amount.height,
    justifyContent: "center",
    paddingHorizontal: spacing.small,
    backgroundColor: colours.page,
    borderColor: colours.rule,
    borderWidth: lines.hairline,
    borderRadius: radii.amount,
  },
  sizer: { opacity: 0 },
  amountLine: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.small,
  },
  amountField: { flex: 1, minWidth: 0 },
  details: { marginTop: -spacing.medium, marginLeft: kindInset },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  monthly: { marginLeft: "auto" },
  inline: {
    marginTop: spacing.extraSmall,
    paddingTop: spacing.small,
    borderTopColor: colours.surface,
    borderTopWidth: lines.hairline,
  },
  below: {
    paddingTop: spacing.medium,
    paddingHorizontal: spacing.large,
    paddingBottom: spacing.medium,
  },
  balance: { flexDirection: "row", gap: spacing.medium },
  balanceField: { flex: 1, minWidth: 0 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    height: sizes.whenPicker.row,
    borderBottomColor: colours.surface,
    borderBottomWidth: lines.hairline,
  },
  choicePart: { height: "100%", flexDirection: "row", alignItems: "center", flexShrink: 1 },
  choiceRest: {
    flex: 1,
    height: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.small,
  },
  apart: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
  tick: { width: sizes.captureSheet.menu.tick },
  pressed: { backgroundColor: colours.shade },
  added: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.extraSmall,
    marginTop: spacing.extraSmall,
    paddingTop: spacing.extraSmall,
    borderTopColor: colours.surface,
    borderTopWidth: lines.hairline,
  },
  said: { flex: 1, minWidth: 0 },
});
