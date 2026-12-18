import { type BudgetKindName, formatRepeat, monthlyAmount, type RepeatRule } from "@foyer/shared";
import { describeAmount } from "../budget/bills";
import { kindNames } from "../budget/budget-document";
import { comesMonthly, howOftenOn, twiceAMonth } from "../budget/budget-item";

/** How a budget item comes when the capture opens: every month. */
export const everyMonth: RepeatRule = { frequency: "monthly", interval: 1, on: null };

/** How often a budget item comes, as the capture's chip says it, such as "Monthly", "Every week",
 *  "Every 2 weeks", "Twice a month", "Every 3 months" or "Yearly". */
export function howOftenChip(rule: RepeatRule): string {
  switch (rule.frequency) {
    case "daily":
      return rule.interval === 1 ? "Daily" : `Every ${rule.interval} days`;
    case "weekly":
      return rule.interval === 1 ? "Every week" : `Every ${rule.interval} weeks`;
    case "monthly":
      if (rule.on && "days" in rule.on) return "Twice a month";
      return rule.interval === 1 ? "Monthly" : `Every ${rule.interval} months`;
    case "yearly":
      return rule.interval === 1 ? "Yearly" : `Every ${rule.interval} years`;
  }
}

/** How many weeks or months apart an offer of every few weeks or months comes: `every`, which
 *  changes from 2 to `most`. */
export type Apart = { readonly every: number; readonly most: number; readonly unit: string };

/** One of the ways the capture offers for how often a budget item comes, worded from its due date:
 *  its name, such as "Every 2 weeks", when it comes, such as "on Fridays", and its rule. */
export type HowOftenOffer = {
  readonly label: string;
  readonly on: string;
  readonly rule: RepeatRule;
  readonly apart?: Apart;
};

const mostWeeks = 52;
const mostMonths = 12;

/** The ways a budget item due on `date` can come, from every week to every year, with the rule it
 *  comes by now, `rule`, keeping how many weeks or months apart it comes in its offer. */
export function howOftenOffers(date: string, rule: RepeatRule, locale?: string): HowOftenOffer[] {
  const weeksApart = rule.frequency === "weekly" && rule.interval > 1 ? rule.interval : 2;
  const monthsApart =
    rule.frequency === "monthly" && rule.interval > 1 && !(rule.on && "days" in rule.on)
      ? rule.interval
      : 3;
  const rules: { rule: RepeatRule; apart?: Apart }[] = [
    { rule: { frequency: "weekly", interval: 1, days: [] } },
    {
      rule: { frequency: "weekly", interval: weeksApart, days: [] },
      apart: { every: weeksApart, most: mostWeeks, unit: "weeks" },
    },
    { rule: { frequency: "monthly", interval: 1, on: twiceAMonth(date) } },
    { rule: everyMonth },
    {
      rule: { frequency: "monthly", interval: monthsApart, on: null },
      apart: { every: monthsApart, most: mostMonths, unit: "months" },
    },
    { rule: { frequency: "yearly", interval: 1, on: null } },
  ];
  return rules.map(({ rule, apart }) => ({
    label: offerLabel(rule),
    on: howOftenOn(rule, date, locale),
    rule,
    ...(apart ? { apart } : {}),
  }));
}

function offerLabel(rule: RepeatRule): string {
  if (rule.frequency === "monthly" && rule.interval === 1 && !rule.on) return "Every month";
  if (rule.frequency === "yearly" && rule.interval === 1) return "Every year";
  return howOftenChip(rule);
}

/** Which of `offers` the rule `rule` is, or null when it's none of them. */
export function offerOfRule(offers: readonly HowOftenOffer[], rule: RepeatRule): number | null {
  const at = offers.findIndex((offer) => formatRepeat(offer.rule) === formatRepeat(rule));
  return at < 0 ? null : at;
}

/** An offer of every few weeks or months, coming `every` weeks or months apart. */
export function comingApart(offer: HowOftenOffer, every: number): RepeatRule {
  const { rule, apart } = offer;
  if (!apart || rule.frequency === "daily") return rule;
  const interval = Math.min(Math.max(every, 2), apart.most);
  return { ...rule, interval } as RepeatRule;
}

/** The rule a budget item comes by once its due date moves to `date`: twice a month comes on the
 *  new day and the one two weeks from it, and any other rule stays, coming from the new day. */
export function ruleOnNewDay(rule: RepeatRule, date: string): RepeatRule {
  if (rule.frequency === "monthly" && rule.on && "days" in rule.on) {
    return { ...rule, on: twiceAMonth(date) };
  }
  return rule;
}

/** What the capture prints at the end of its chips for an item of `amount` in minor units coming by
 *  `rule`: what it comes to in a month, as in "$650 a month", or null when it comes every month. */
export function monthlyLine(
  amount: bigint,
  rule: RepeatRule,
  currency: string,
  locale?: string,
): string | null {
  if (comesMonthly(rule)) return null;
  const monthly = monthlyAmount(amount, formatRepeat(rule));
  return monthly === null ? null : `${describeAmount(monthly, currency, locale)} a month`;
}

/** What the capture says once it has added `title` as an item of `kind`, such as "“Internet” is in
 *  Expenses", or, added to the draft `draftName`, "“Internet” is in Expenses in “Move”". */
export function addedToKind(title: string, kind: BudgetKindName, draftName?: string): string {
  const said = `“${title.trim()}” is in ${kindNames[kind]}`;
  return draftName === undefined ? said : `${said} in “${draftName}”`;
}
