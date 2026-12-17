# How does the budget work?
Decided in #876 and #884

**Applies when:** storing, syncing or changing the Budget space, budget items, their amounts, kinds and rules, or the household's currency, or working out what a budget item comes to in a month.

**Answer:**
- **Foyer plans the household's money; it doesn't track spending.** It stores what is expected to come in and go out, never what was actually spent, and no accounts. A bill whose amount changes keeps one estimate.
- **One Budget space per household,** of kind `budget` (`what-is-a-space-and-who-can-see-it.md`):
  - The household makes it, in its first storage, or in the storage change that added it for a household that already existed. It is named "Budget" and starts ochre. It has no `owner_id` and no `created_by`.
  - Every member sees it, as a shared space, including members who join later.
  - Its name never changes, and it is never archived, deleted or left. Any member can change its colour, and show or hide its done bills.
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
  - `paid_by_hand`: whether someone pays it, rather than it being paid automatically. Only an Expense, a Debt or a Subscription can be paid by hand; Income and Budgets never are.
  - Its words are its document: lines under it, as for a task (`can-items-hold-other-items.md`). It has no `description`, no time of day and no stickers. It stays at the top of the list, and nothing but lines goes under it.
  - Each field keeps the time and id of the change that set it last, and the change made last wins.
- **A bill paid by hand is a repeating task.** Anyone who sees it ticks it when it's paid, with `TaskTick`'s occurrence its due date and `next_date` its next one, and can untick it, as `how-do-tasks-work.md` says. A bill paid automatically, and a Budget, can't be ticked.
  - It shows on Today and in the calendar's day lists on its due date, and counts as a task on the week and the month, as a repeating task does, with its amount beside it. There is no second task to keep in step with it. Ticking it changes no amount; it only marks that due date paid.
  - Bills paid automatically, Income and Budgets never show there.
- **The monthly amount is never stored.** `monthlyAmount` in `@foyer/shared` works it out from the amount and the rule: what it comes to in a year, divided by 12, rounded half up to a whole minor unit. A week is a 52nd of a year, so a weekly amount comes to 52 ÷ 12 of itself. Twice a month comes 24 times a year. `budgetSums` adds each kind's monthly amounts, and what goes out: every kind but Income. A kind's share of what goes out is its sum divided by that.
- **The list:**
  - The kinds are sections the list always draws, in their order, and are never stored. A budget item is in its kind's section.
  - The household's own headings are lines at the top of the Budget space's list (`what-does-a-spaces-list-hold.md`). Each says the section it's in with `budget_kind`, which the household requires on a line at the top of the Budget space's list and refuses on every other line. Own headings carry no sum.
  - A line in the Budget space keeps its parent: lines at the top stay in their section's place, and lines under a budget item stay in its document. A line there never turns into a task.
  - Showing the list is built in #879.
- **The household's currency:** one, an ISO 4217 code in `household.currency`, with no setting and no way to change it.
  - The household takes it, once, from the languages the browser or app asks for (`Accept-Language`), at the first sign-in or sync connection whose languages name a region with a currency of its own. A language without a region, such as `fr`, counts as the region it's most used in. A household that already existed takes it as soon as a member's browser connects.
  - Devices receive it as the Budget space's `currency`, empty until it's taken. It gives everyone the same symbol and the number of digits in a minor unit.
- **Changes,** by any member:
  - `ItemCreate` with `kind` `budget`, `budget_kind`, `amount`, `repeat`, `date` and `paid_by_hand`, in the Budget space. Budget items are added only through quick capture, built in #881.
  - `ItemSetAmount {item_id, amount}`.
  - `ItemSetBudgetKind {item_id, budget_kind, date}`. Becoming Income or a Budget makes it paid automatically; becoming a Budget clears its date and makes it come monthly. A Budget becoming another kind takes `date` as when it's next due, which is required then and refused otherwise.
  - `ItemSetPaidByHand {item_id, paid_by_hand}`.
  - `ItemSetTitle`, `ItemSetDate`, `ItemSetRepeat`, `ItemSetPosition` and `ItemDelete` work as for other items, within the rules above.
  - Refused: `ItemSetDescription` with words, `ItemSetTime`, `ItemSetParent`, `ItemSetKind` to or from a budget item, and `ItemMove` into or out of the Budget space.
  - `ListLineCreate`'s `budget_kind`, as above.
- Devices receive budget items as `Item` with `budget_kind`, `amount` and `paid_by_hand`, lines as `ListLine` with `budget_kind`, and the Budget space as `Space` with `currency`.

**Why:**
- The household wants to see where its money is meant to go each month, not keep accounts; tracking what was spent is a different, heavier job.
- Money is the whole household's, so there is one plan, shared and always there, with nothing to archive or leave.
- People know their bills as "every 2 weeks" or "once a year"; Foyer turns them into the one figure a monthly plan needs. Working it out in one shared place keeps every view and device agreeing, and storing only what people said keeps it right when the rule changes.
- Reusing the repeat rule, the due date and completions means a bill paid by hand ticks, repeats and shows like any repeating chore, with nothing new to sync.
- Whole minor units never round wrongly as they add up, and one currency for the household gives everyone the same symbol without asking.
- Fixed kinds keep every household's plan in the same shape, and headings inside a kind let a household group its own items.

**Rejected:**
- Tracking spending, accounts or actual amounts: the owner wants a plan, not a ledger.
- A savings mark or kind: a Budget covers it.
- Rules more often than weekly, or rarer than yearly: the owner kept how often an item comes between weekly and yearly.
- Storing the monthly amount: it would go stale whenever the amount or rule changes.
- A currency setting: the owner wants the currency kept quietly, with nothing to choose.
- Kinds stored as lines of the list: they would have to be made, kept in order and protected from deleting.
- A `description` field: an item's words live in its document, as a task's do since #772.
