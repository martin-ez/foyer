# How does the budget work?
Decided in #876, #877, #878, #884, #890, #901, #957, #967, #1032, #1033, #1046, #1087, #1329 and #1367

**Applies when:** storing, syncing or changing the Budget, its items, a Debt's balance and rate, the household's currency, or drafts and earlier plans, or working out what something comes to in a month or what a Debt owes.

**Answer:**
- **Foyer plans the household's money; it doesn't track spending.** It stores what's expected to come in and go out, never what was spent, and no accounts. A bill whose amount changes keeps one estimate.
- **There's one Budget,** a space of its own kind that the household makes (`what-is-a-space-and-who-can-see-it.md`). Every member sees it and can change it, and it's never renamed, archived, deleted or left. It holds only budget items, their documents, and headings. Nothing in it goes to Google Calendar.

**Its items**
- **There are five kinds,** the fixed sections of its page, in this order: Income, Expenses, Debt, Subscriptions and Budgets. A Budget is a monthly limit, also used for savings.
- **A budget item has:**
  - **An amount,** in whole minor units of the currency, such as cents. 0 means nobody has given one yet, and counts as nothing.
  - **How often it comes,** as a repeat rule (`how-do-dates-times-and-repeats-work.md`) that never ends: weekly to yearly, or twice a month. A Budget always comes monthly.
  - **When it's next due,** a day without a time, which every kind but a Budget has. A new one holds from then on, not once, wherever it's changed.
  - **Whether someone pays it by hand,** which only an Expense, a Debt or a Subscription can be.
- **A bill paid by hand is a repeating task** (`how-do-tasks-work.md`). It shows on Today and the calendar on its due date, stays due until it's ticked, and moves on when it is. Ticking changes no amount.
- **An item paid automatically** is never ticked, and shows on neither. Its next due date is its rule's first on or after today, which each device works out, and nothing is stored as its dates pass. Once it's paid by hand, its date is set to that next one, so the first to tick isn't one that was already paid.
- **Turning into another kind** changes everything that kind implies in one change, `BudgetSetKind`, such as clearing the date of what becomes a Budget.

**What's worked out, never stored,** by the same code in `@foyer/shared` for every caller
- **What an item comes to in a month:** what it comes to in a year, divided by 12, rounded half up. A week is a 52nd of a year. A kind's share is its part of what goes out, which is every kind but Income.
- **What a Debt owes,** from the latest statement up to that day. Each due date since counts as paid, ticked or not. A payment first covers the interest for its time, a twelfth of the yearly rate for a month, and the rest comes off the balance. A new statement corrects any drift.
- **A Debt that's paid off** counts as nothing from the month after its last payment. Paid by hand, it still comes due until someone deletes it or makes it paid automatically.
- **What comes due between two days,** `ListDue`, for programs only.

**A Debt's statements**
- **A balance and a rate come from a lender's statement,** a row, `DebtStatement`, with the day the balance was true, what was owed, and the yearly rate from then on, or none to keep the one before. They're set from the Debt's page, and a Debt can have none.
- **Every statement is kept, and none is ever changed,** only added or deleted. Of two on the same day, the one set later counts. A Debt that turns into another kind keeps its statements for if it turns back.

**Drafts and earlier plans**
- **A draft tries changes without changing the plan.** It holds only what it changes, never a copy, and devices lay it over the plan as it is now. Every member sees and changes each draft, and several can be open at once.
  - The draft's value wins over the plan's. A change to something deleted since is dropped, and the draft says so.
  - While a draft is open on a device, whatever its person changes in the Budget goes in it, but for ticking a bill, which was paid whatever the household tries out. Leaving the Budget closes the draft, and throws away one its person made and that changes nothing. Any other goes for good once someone throws it away, so the app asks first.
- **Making a draft the plan** applies all its changes together, as if someone made them that day. Until then, the plan, Today and the calendar stay as they are. A bill it makes paid by hand moves on to its next due date, so it isn't late from the start.
- **Every earlier plan is kept,** with the draft that replaced it, who did it and when. Putting one back opens a draft of the differences. A due date that only moved on isn't one, and statements come back only with a Debt that's added again, since they record what a lender said.

**The page and the currency**
- **Under the total, the page shows what's left each month,** or by how much too much goes out. Inside a kind, the list is the chart: each part has its sum, its share and a bar.
- **The household has one currency,** taken once from the languages of the first browser or app that names a region (`Accept-Language`). There's no setting for it.

**Why:**
- The Budget says where a household's money is meant to go each month. Tracking what was spent is a different, heavier job.
- People know their bills as "every 2 weeks" or "once a year". Storing what they said, and working out the rest in one place, keeps every view and device agreeing, and right when the rule changes.
- As a repeating task, a bill paid by hand ticks, repeats and shows like any chore, with nothing new to sync.
- Fixed kinds keep every plan in the same shape, and headings let a household group its own items.
- Working out a Debt from the payments already planned keeps its balance current without tracking them. Keeping every statement lets earlier plans be worked out as they stood.
- A household plans changes together and over days, while the bills keep being paid. A draft that holds only its changes stays right as the plan moves under it.
- Making a draft the plan keeps the one before, so it can be undone as deliberately as it was done.

**Rejected:**
- Tracking spending, accounts or actual amounts: the Budget is a plan, not a ledger.
- A kind or mark for savings: a Budget covers it.
- Rules more often than weekly, or rarer than yearly.
- A currency setting: one more thing to choose, when the browser or the app already says the region.
- Kinds stored as lines of the page: they'd have to be made, kept in order and protected from deleting.
- Counting only ticked payments: automatic ones are never ticked.
- Requiring a statement when a Debt is made: its balance may not be known yet.
- A draft as a copy of the plan, or throwing one away once the plan changes under it: the copy would go stale, and the other loses what people worked out.
- Moving each automatic item's date on every day: a write and a sync for a date every device can work out.
- Leaving a paid-off Debt that's paid by hand off Today: what's paid by hand stays until someone changes it.
