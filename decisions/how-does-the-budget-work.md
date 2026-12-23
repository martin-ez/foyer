# How does the budget work?
Decided in #876, #877, #878, #884, #890, #901, #957, #959, #967, #1032, #1036, #1046, #1087 and #1107

**Applies when:** storing, syncing or changing the Budget space, budget items, their amounts, kinds and rules, a Debt's balance and rate, the household's currency, or drafts and earlier plans of the budget, or working out what a budget item comes to in a month or what a Debt owes.

**Answer:**
- **Foyer plans the household's money; it doesn't track spending.** It stores what is expected to come in and go out, never what was actually spent, and no accounts. A bill whose amount changes keeps one estimate.
- **One Budget space per household,** of kind `budget` (`what-is-a-space-and-who-can-see-it.md`):
  - The household makes it, in its first storage, or in the storage change that added it for a household that already existed. It is named "Budget" and starts ochre. It has no `owner_id` and no `created_by`.
  - Every member sees it, as a shared space, including members who join later.
  - Its name never changes, and it is never archived, deleted or left. Any member can change its colour. The household refuses showing or hiding its done items, since a bill paid by hand moves on to its next due date when ticked and is never done in its list.
  - It has no notebook and no Google calendar.
  - It holds only budget items and lines of its list, and budget items live only there.
- **Five kinds of budget item,** the fixed sections of its list, in this order: Income, Expenses, Debt, Subscriptions and Budgets. Stored as `budget_kind`: `income`, `expense`, `debt`, `subscription` or `budget`. A Budget is a monthly limit, also used for savings; there is no savings kind.
- **A budget item** is an item of kind `budget` (`what-is-an-item.md`), with:
  - `title`.
  - `budget_kind`.
  - `amount`: a whole number of the currency's minor units, such as cents, more than 0 and at most 10,000,000,000,000. Devices send and receive it as an `int64`.
  - `repeat`: how often it comes, as a repeat rule (`how-do-tasks-work.md`), with `repeat_from` always `schedule`. Every budget item has one:
    - weekly, or every N weeks up to 52, on its due date's weekday;
    - twice a month, on two days of every month, such as `FREQ=MONTHLY;BYMONTHDAY=1,15`;
    - monthly, or every N months up to 12, on a day of the month or a weekday's place in it;
    - yearly.

    Daily rules and rules rarer than yearly are refused. A Budget always comes `FREQ=MONTHLY`.
  - `date`: when it's next due. Every kind but a Budget has one, and it is never cleared. A Budget has none.
    - A bill paid by hand is due on its `date` until it's ticked, even once past, and ticking moves it on.
    - An item paid automatically is never ticked, so its `date` is only where its rule starts. Devices show its next due date as its rule's first date on or after their today, counted from `date`, and nothing is stored or synced as its dates pass.
    - When an item paid automatically becomes paid by hand, the device sends `ItemSetDate` with that next due date beside `ItemSetPaidByHand`, as one action, or puts it in the same change of a draft. Then the first one to tick is the next, not every one paid automatically since `date`.
    - A draft can stay open past that date. When it's made the plan, each bill it makes paid by hand, from paid automatically, whose date is before the device's today moves on to its rule's first date on or after that today, as `dueDateFrom` in `@foyer/shared` works it out, in the same action. A bill the draft adds keeps the date it was given.
  - `paid_by_hand`: whether someone pays it, rather than it being paid automatically. Only an Expense, a Debt or a Subscription can be paid by hand; Income and Budgets never are.
  - Its words are its document: lines under it, as for a task (`can-items-hold-other-items.md`). It has no `description`, no time of day and no stickers. It stays at the top of the list, and nothing but lines goes under it.
  - Each field keeps the time and id of the change that set it last, and the change made last wins.
- **A bill paid by hand is a repeating task.** Anyone who sees it ticks it when it's paid, with `TaskTick`'s occurrence its due date and `next_date` its next one, and can untick it, as `how-do-tasks-work.md` says. A bill paid automatically, and a Budget, can't be ticked.
  - It shows on Today and in the calendar's day lists on its due date, and counts as a task on the week and the month, as a repeating task does, with its amount beside it. There is no second task to keep in step with it. Ticking it changes no amount; it only marks that due date paid.
  - Bills paid automatically, Income and Budgets never show there.
  - A Debt paid by hand keeps coming due there once it's paid off, with its amount, until someone deletes it or makes it paid automatically.
- **The monthly amount is never stored.** `monthlyAmount` in `@foyer/shared` works it out from the amount and the rule: what it comes to in a year, divided by 12, rounded half up to a whole minor unit. A week is a 52nd of a year, so a weekly amount comes to 52 ÷ 12 of itself. Twice a month comes 24 times a year. `budgetSums` adds each kind's monthly amounts, and what goes out: every kind but Income. A kind's share of what goes out is its sum divided by that.
  - A Debt paid off before the month counts as nothing: `paidOffBefore` says so when its last payment, as `workOutDebt` works it out, is due in an earlier month than the day the sums are for. That day is today for the plan and a draft, and the day it was made the plan for an earlier plan. A Debt nothing can be worked out for counts as it comes.
  - Its line in the list reads Paid off in its amount's place, and its document reads Paid off.
- **A Debt's balance and rate come from statements,** rows of `debt_statements`, as a lender's statement gives them:
  - `id`, made by the device; `item_id`, the Debt; `on`, the day the balance was true, as a plain ISO 8601 date, with that day's payment already taken off; `balance`, what was owed in minor units, from 0 to 10,000,000,000,000; `rate`, the yearly rate from that day on, in hundredths of a percent, from 0 to 100,000, or empty to keep the rate of the statement before; and `set_at` and `set_by`.
  - Every statement is kept, and none is ever changed: statements are only added and deleted, so none conflicts. Of two on the same day, the one set later counts, then the one with the larger id.
  - A Debt can have none: its balance is set when it's added, or later from its document. Its last statement can be deleted.
  - Only a Debt takes a new statement. A Debt that turns into another kind keeps its statements, and has them again if it turns back. They're deleted with their item.
  - Whoever sees the item sees them: every member.
- **What a Debt owes is worked out, never stored.** `workOutDebt` in `@foyer/shared` works it out for a day, from the latest statement on or before that day:
  - It steps through the Debt's due dates after the statement's day, on its rule's dates counted from its due date, before it as well as after. Payments count on their due dates whether they're ticked or not, and a new statement corrects any drift.
  - Each payment adds the interest for the time it covers, at a twelfth of the yearly rate a month: a month's for a monthly payment, a 52nd of a year's for a weekly one. Interest is rounded half up to a minor unit. Then the payment takes off the amount, or on the last payment what's left.
  - That gives the balance at the end of the day, the month the last payment is due, the interest still to pay after the day, and how much of the payments due that month is interest.
  - When a payment's interest is at least its amount, the Debt is never paid off. Foyer looks 100 years ahead for the month it's paid off.
  - Nothing is worked out until a statement is on or before the day and one of them gives a rate. Drafts and earlier plans are worked out as of their day, so statements set for later days don't count.
  - Showing it in the item's document is built in #883.
- **The list:**
  - The kinds are sections the list always draws, in their order, and are never stored. A budget item is in its kind's section.
  - The household's own headings are lines at the top of the Budget space's list (`what-does-a-spaces-list-hold.md`). Each says the section it's in with `budget_kind`, which the household requires on a line at the top of the Budget space's list and refuses on every other line. Own headings carry no sum.
  - A line in the Budget space keeps its parent: lines at the top stay in their section's place, and lines under a budget item stay in its document. A line there never turns into a task.
  - Showing the list is built in #879.
- **Drafts: the household tries changes to the plan without changing it.**
  - A draft is a row of `budget_drafts`: `id`, made by the device; `name`, trimmed, never blank and at most 100 characters; `made_by` and `made_at`; and `closed_at`, set when it's made the plan. Several can be open at once, and every member sees and changes each of them.
  - It holds only its changes, never a copy of the plan: one row of `budget_draft_changes` for each item or line it adds, changes or removes, with `target` (`item` or `line`), `target_id`, `change` (`add`, `edit` or `remove`) and only the fields it sets. Each field keeps the time and id of the change that set it last, and the change made last wins. An added item or line takes `target_id` as its id when the draft is made the plan.
  - Devices lay a draft over the plan as it is now, so a draft whose plan changed under it is kept. Where the plan changed a field the draft changes too, the draft's value shows with the plan's struck through beside it. A change to an item or line deleted since is dropped, and the draft says so.
  - The plan, Today and the calendar don't change until a draft is made the plan. Then its changes are applied together as the changes they stand for, as if a member made them that day, and the draft is closed, keeping its changes. If one of them is refused, nothing is applied and the draft stays open. Other open drafts stay open over the new plan.
  - A draft thrown away is deleted with its changes, and changes nothing.
- **Every earlier plan is kept,** as a row of `budget_versions`: the plan as it was just before a draft was made the plan, with `draft_id`, `draft_name`, `made_by` and `made_at`. `plan` holds its budget items, its lines and each Debt's latest statement, with the one before that gives a rate when the latest keeps the rate before. Putting one back opens a new draft of the differences:
  - What the plan no longer has is added again, with new ids; what it has that the earlier plan didn't is removed; and what both have but differs is changed.
  - A Debt's statements record what a lender said, so they're put back only with a Debt added again.
  - Due dates move on as bills are paid, so a due date differs only if the earlier plan's, moved on by its rule to the device's today, isn't the plan's now. An item paid automatically now that the earlier plan paid by hand is due again from its rule's first date on or after the device's today, as when it's made paid by hand.
- Showing drafts and earlier plans is built in #885.
- **The household's currency:** one, an ISO 4217 code in `household.currency`, with no setting and no way to change it.
  - The household takes it, once, from the languages the browser or app asks for (`Accept-Language`), at the first sign-in or sync connection whose languages name a region with a currency of its own. A language without a region, such as `fr`, counts as the region it's most used in. A household that already existed takes it as soon as a member's browser connects.
  - Devices receive it as the Budget space's `currency`, empty until it's taken. It gives everyone the same symbol and the number of digits in a minor unit.
- **Changes,** by any member:
  - `ItemCreate` with `kind` `budget`, `budget_kind`, `amount`, `repeat`, `date` and `paid_by_hand`, in the Budget space. Budget items are added only through quick capture.
  - `ItemSetAmount {item_id, amount}`.
  - `ItemSetBudgetKind {item_id, budget_kind, date}`. Becoming Income or a Budget makes it paid automatically; becoming a Budget clears its date and makes it come monthly. A Budget becoming another kind takes `date` as when it's next due, which is required then and refused otherwise.
  - `ItemSetPaidByHand {item_id, paid_by_hand}`, with `ItemSetDate` when an item paid automatically becomes paid by hand, as `date` says.
  - `ItemSetTitle`, `ItemSetDate`, `ItemSetRepeat`, `ItemSetPosition` and `ItemDelete` work as for other items, within the rules above.
  - Refused: `ItemSetDescription` with words, `ItemSetTime`, `ItemSetParent`, `ItemSetKind` to or from a budget item, and `ItemMove` into or out of the Budget space.
  - `ListLineCreate`'s `budget_kind`, as above.
  - `DebtSetStatement {statement_id, item_id, on, balance, rate}`, with `rate` left out to keep the one before. A device changing only the rate from a day sends the balance it works out for that day.
  - `DebtDeleteStatement {statement_id}`, whoever set it.
  - `DraftCreate {draft_id, name}`, `DraftRename {draft_id, name}`, `DraftDiscard {draft_id}` and `DraftApply {draft_id, on}`, with `on` the device's today. A `DraftApply` without `on`, from a device not yet updated, leaves every due date as the draft has it.
  - `DraftChange {draft_id, target_id, target, change, fields}`, merging into what the draft already does to that item or line, and `DraftUndoChange {draft_id, target_id}`, which takes it back.
  - `DraftUndoStatement {draft_id, item_id}`, which takes back only the statement a draft sets for a Debt and keeps the rest of what it does to the item. An edit left setting nothing is taken back whole, and an item the draft adds stays added. A draft never deletes the plan's statements: they record what a lender said.
  - `DraftFromVersion {draft_id, version_id, name, on}`, with `on` the device's today.
- Devices receive budget items as `Item` with `budget_kind`, `amount` and `paid_by_hand`, lines as `ListLine` with `budget_kind`, statements as `DebtStatement`, drafts as `BudgetDraft` and `BudgetDraftChange`, earlier plans as `BudgetVersion`, and the Budget space as `Space` with `currency`.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **A household that starts in the new app takes its currency the same way,** once, from the languages of the first sign-in or sync connection that name a region with a currency of its own. A converted household keeps the one it has. Devices receive it as `Household.currency`, since it belongs to no document.
- **A budget item is an item at the top of the Budget,** with a kind and an amount. Being a task is what says it's paid by hand. An amount of 0 means nobody has given one yet.
- **Turning into another kind** changes everything that kind implies in one change, `BudgetSetKind {item_id, kind, due}`, with a due date for a Budget that needs one.
- **A draft** still holds only its changes, each value the one set last. Making it the plan applies them all or none, but for changes to what was deleted since, and keeps the plan before as an earlier plan.
- **What's left each month is shown,** under a strip of what comes in, cut by where it goes, or by how much too much goes out.
- **Inside a kind, the list is the chart:** each heading, and each item outside one, has its share, its sum and a bar that starts where the one above ended, in the list's own order. A heading carries a sum there, and none on the Budget's first page.
- **An item due on the 29th, 30th or 31st comes on a shorter month's last day,** rather than skipping that month, with the rule `repeatOn` makes. Only the new app makes and takes those rules in the Budget: today's app still refuses them.
- **A budget item still never ends** on a day or after a number of times. When a Debt ends is worked out.
- **A new due date holds from then on,** not once, wherever it's changed.
- **While a draft is open, whatever someone changes in the Budget goes in the draft,** but for ticking a bill, which was paid whatever the household tries out. Leaving the Budget closes the draft, and throws it away if it changes nothing and that member made it.

**Why:**
- The household wants to see where its money is meant to go each month, not keep accounts; tracking what was spent is a different, heavier job.
- Money is the whole household's, so there is one plan, shared and always there, with nothing to archive or leave.
- People know their bills as "every 2 weeks" or "once a year"; Foyer turns them into the one figure a monthly plan needs. Working it out in one shared place keeps every view and device agreeing, and storing only what people said keeps it right when the rule changes.
- Reusing the repeat rule, the due date and completions means a bill paid by hand ticks, repeats and shows like any repeating chore, with nothing new to sync.
- Whole minor units never round wrongly as they add up, and one currency for the household gives everyone the same symbol without asking.
- Fixed kinds keep every household's plan in the same shape, and headings inside a kind let a household group its own items.
- A lender's statement is how a household knows what it owes. Working the rest out from the payments the budget already plans keeps the balance current without tracking payments, which Foyer doesn't do, and an automatic payment is never ticked.
- Keeping every statement lets drafts and earlier plans be worked out as they stood on their day.
- A statement set by mistake has to be taken back: setting another only outweighs it, and one dated after today by mistake takes over again on its day. In a draft, taking back only the statement keeps the draft's other changes to the same Debt.
- A household plans changes together and over days, such as a move or a new job, while the bills keep being paid. A draft that holds only its changes stays right as the plan moves under it, and keeping the plan unchanged until it's made the plan keeps Today and the calendar true meanwhile.
- Keeping every earlier plan, and putting one back through a draft, lets the household undo a change to the plan as deliberately as it made it.
- Interest at a twelfth of the yearly rate a month is simple enough to follow by hand, and the item's document says it's "worked out monthly".
- Nothing marks an automatic payment's dates paid, and every device can work out the next one from its rule, as each works out Today. Once someone pays it by hand, the ones before were paid automatically, so the first to tick is the next. That holds from the day the change reaches the plan, however long its draft was open.
- A paid-off Debt takes nothing from the month, so counting it would overstate what goes out. Today and the calendar show bills as the household set them up, without working out what a Debt owes, so one paid by hand stays there until someone changes it.

**Rejected:**
- Tracking spending, accounts or actual amounts: the owner wants a plan, not a ledger.
- A savings mark or kind: a Budget covers it.
- Rules more often than weekly, or rarer than yearly: the owner kept how often an item comes between weekly and yearly.
- Storing the monthly amount: it would go stale whenever the amount or rule changes.
- A currency setting: the owner wants the currency kept quietly, with nothing to choose.
- Kinds stored as lines of the list: they would have to be made, kept in order and protected from deleting.
- A `description` field: an item's words live in its document, as a task's do since #772.
- Counting only ticked payments: Foyer plans and doesn't track, and automatic payments are never ticked.
- Keeping only a Debt's latest statement: drafts and earlier plans need the balance as it stood on their day.
- A draft as a copy of the whole plan: it would go stale as soon as the plan changed under it.
- Throwing away a draft whose plan changed under it: the owner wants it kept, laid over the current plan.
- Keeping only some earlier plans: the owner wants every one kept.
- Requiring a statement when a Debt is made: the owner wants its balance set now or later, from its document.
- A daily job that moves each automatic item's `date` to its next due date: a write and a sync for every item each time one comes due, for a date every device can work out.
- Leaving a paid-off Debt paid by hand off Today and the calendar after its last payment: the owner wants it to keep coming due until someone deletes it or makes it paid automatically.
- The device moving a draft's due dates on with `DraftChange` just before `DraftApply`: making a draft the plan would take two actions instead of one.
- Leaving the date a draft gave a bill it makes paid by hand, however late it's made the plan: the bill would come onto Today overdue, with every due date since to tick.
