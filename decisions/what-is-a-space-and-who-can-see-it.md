# What is a space, and who can see what?
Decided in #72, #98, #328, #760, #1032, #1044, #1081, #1251, #1266, #1283, #1367, #1511, #1544 and #1591

**Applies when:** creating, renaming, colouring, sharing, archiving or restoring a space, giving one an icon, hiding its done tasks, moving an item between spaces, deciding which devices receive a change, or designing anything about sharing or privacy.

**Answer:**
- **Spaces decide who sees what.** Every item lives in exactly one space, and every member who can see a space can see and edit what's in it. There are no rules for single items, so moving one to another space changes who sees it.
- **A space is an item without a parent,** with a kind, an owner, a colour, and whether it's shared, archived and shows done tasks, as `foyer.documents.v1.Space`. Its name is the item's title. There are four kinds:
  - **An ordinary space** is private to whoever makes it, until they share it with everyone, members who join later included.
  - **The Inbox:** one for each member, made as they join, for what they haven't sorted into a space yet.
  - **The Budget:** one for the household, which every member sees (`how-does-the-budget-work.md`).
  - **Habits:** one for each member, made as they join, which only they ever see (`how-do-habits-work.md`).
  - The Inbox, the Budget and Habits can't be made, renamed, shared, archived or deleted.
- **A shared space belongs to everyone:** any member can rename, recolour, archive or restore it, and only its owner a private one.
- **Sharing shows everyone all of a space,** and can't be undone once something is in it, which the app says first. It needs a connection. A program can only ask to share one, with an address where its owner confirms.
- **A new space stays on the device** until it has a name or something in it, when it's called "New space" if nobody named it.
- **Archiving replaces deleting.** For everyone, an archived space leaves the calendar and Today, and moves to a folded list at the end of the menu, and what's still to come leaves Google Calendar. Search still finds what's in it, marked as archived. It's read-only until someone restores it, and the household refuses every change inside it, moves in or out included.
- **Names** are trimmed, not blank, and at most 120 Unicode code points. They're unique, ignoring case, among the spaces that whoever makes the change sees, archived ones included.
  - A new space whose name clashes is numbered, as in "Groceries 2", since one made offline can already hold items. So is one that's shared while another space has its name, for everyone. A rename that clashes is refused.
- **Colours** are eight muted ones, stored by name: `terracotta`, `sage`, `berry`, `slate`, `ochre`, `plum`, `teal`, `moss`. The names are the contract, and how they look is design. The Inbox and Habits have none, though each habit has its own, and the Budget is always ochre: the household refuses another, and nothing reads the one that's stored for it.
- **A space can have an icon too,** the item's own, one of those any item can have. It takes the place of the space's tab wherever the space has a row or a button of its own. An icon that was once offered stays, even where the library it's from drops it.
- **A space can hide its done tasks,** for everyone who sees it. They leave its own page only, and one that holds something that isn't done stays. A line at the foot of the page says how many are hidden, and shows them for a moment to whoever presses it. The Inbox always hides its own, with no setting for it.
- **"Coming up"** is at the top of a space's page: the next event or task in it, however deep, when it's at most seven days away. It's shown there as well as in its place on the page. A late task isn't, as it's behind, and neither is something once it has started. The Inbox, the Budget and Habits have none.
- **The menu** lists the shared spaces first, then the private ones, each in an order of the person's own, which is the same on all their devices. The Budget has a place of its own, after the Inbox, and so do Habits, after the Budget.
- **A link to something a member can't see** stays in the text, and the household never says what it leads to.

**Why:**
- One rule for each container is easier to understand and enforce than permissions on each item. In a household of a few people, "shared" means the household.
- An Inbox for each person keeps unfiled captures out of every other view, and every item in one space.
- Unique names keep spaces apart in every list. Checking them only among what each person sees keeps private names private.
- A colour tells spaces apart where their items meet, such as on Today, and an icon does in the menu, above all on the iPad's strip, which has no names. Stored names let the palette change without converting anything.
- Hidden for everyone, done tasks leave the same page for all who share it, and a long list of chores stays short without losing what got done.
- A task done in the Inbox was usually something quick, done before it was ever sorted. Left there, it would only be in the way of what still has to be.
- One thing that's next says what to get ready for. A list of everything ahead would be the calendar again, above a page that already holds it.
- Archiving tidies the menu without loss. Read-only keeps a restore exact, and counting archived names means restoring never renames.

**Rejected:**
- Visibility for each item: it may be useful later, but adds complexity now.
- Chosen members for each shared space: every change of members sends or removes a whole space on their devices. It can come later as an optional field, with nothing to convert.
- Private and shared as two kinds of space: one would have to be copied into the other to share it.
- One private space for each person: it can't keep projects apart.
- Captures kept in another space with an "unfiled" mark: every view of it would have to leave them out.
- Refusing a new space whose name clashes: it would also refuse the items added to it offline.
- Checking a name against every member's private spaces, or refusing to share one whose name is taken: both say that a private name exists. Numbering a shared one only hints at it.
- Deleting a space for good: it can't be undone. It can come later, beside archiving.
- Showing hidden done tasks from the space's menu: nothing on the page would say that some are hidden.
- Colours worked out from the space's id: nobody could choose them, and neighbours could match.
