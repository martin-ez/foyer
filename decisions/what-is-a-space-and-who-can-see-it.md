# What is a space, and who can see what?
Decided in #10, #13, #30, #72, #98, #328, #753, #876, #959, #1032, #1036, #1044, #1081, #1190, #1251, #1053, #1273, #1283, #1311, #1249, #1266 and #1062

**Applies when:** creating, renaming, colouring, sharing, archiving or restoring a space, giving one an icon, showing, hiding or looking at its done tasks, moving an item between spaces, deciding which devices receive a change, or designing anything about sharing or privacy.

**Answer:**
- **Spaces decide who sees what.** Every item lives in exactly one space, and every member who can see a space can see and edit its items. There are no rules for single items. Moving an item to another space changes who sees it.
- **A space is an item without a parent,** with a kind, an owner, a colour, and whether it's shared, archived and shows done tasks, as `foyer.documents.v1.Space`. Its name is the item's title. There are three kinds:
  - **An ordinary space** starts private to the member who makes it. Its owner can share it with everyone, members who join later included.
  - **The Inbox:** one for each member, made as they join, holding their captures until they file them into another space. It's never shared, and has no name or colour.
  - **The Budget:** one for the household, which every member sees. It holds only budget items, their documents and headings (`how-does-the-budget-work.md`).
  - The Inbox and the Budget can't be made, renamed, shared, archived or deleted.
- **Joining** gives a member only their Inbox, so a new household has just the Inbox and the Budget until someone makes a space.
- **Any member** can rename, recolour, archive or restore a shared space, or show or hide its done tasks, and only its owner a private one.
- **Sharing a private space** shows everyone all of it, and only its owner can. It can go back to private only while nothing is in it.
  - Before one that holds something is shared, the app says who will see it, and that it can't be undone. Sharing needs a connection, so the household can answer at once.
  - A program can only ask to share one, as `foyer space share` does. It gets the space's address in the web app with `?share` after it, which asks the same question of its owner, once they've signed in, also for a space that holds nothing. For anyone else, or a space that's shared already, the address only opens what's there.
  - Sharing rewrites nothing inside the space. Its row records when it was shared, and a device that last caught up before then fetches the whole space, without what's deleted.
- **A new space stays on the device** until it has a name or something is put in it, when it's called "New space" if nobody named it. One left without either is never sent, since the household takes no space without a name.
- **Archiving** replaces deleting: a finished space is archived, and can be restored.
  - It leaves the menu, the calendar and Today, past days included, for everyone. Search still finds its things, marked as archived, and their pages open. What's still to come leaves Google Calendar (`how-does-foyer-keep-google-calendar-in-step.md`).
  - It is read-only. The household refuses every change inside it with "This space is archived. Restore it to change it.", moves in or out included.
  - Its name still counts, so restoring never renames.
- **Names,** checked by the household, and by the app before saving:
  - Trimmed, not blank, and at most 120 Unicode code points.
  - Unique, ignoring case, among the spaces the member making the change sees, archived ones included. Other members' private spaces do not count.
  - A new space whose name clashes is numbered, not refused, as in "Groceries 2", since a space made offline can already hold items. A rename that clashes is refused.
  - **Sharing a space whose name another space has numbers it** too, for everyone, its owner included. Private spaces the owner can't see count here, so the number can hint that someone has one.
- **Colours:** eight muted ones, stored by name: `terracotta`, `sage`, `berry`, `slate`, `ochre`, `plum`, `teal`, `moss`. The names are the contract; how they look is design. The Budget starts ochre, and any member can change its colour.
- **A space can have an icon,** besides its colour: one of those a page or an event can have, or none, as every space starts.
  - **Where it shows:** in the space's colour, in place of its tab, wherever the space has a row or a button of its own, such as the menu, the iPad's strip, search and choosing a space. Small print, such as "in Christmas" under a title, keeps the tab.
  - **Changing it:** in the menu on the space's page, after its colour, by whoever can recolour the space, for everyone who sees it. The household refuses it on an Inbox and the Budget, which keep their own marks.
  - **It's the item's `icon`,** as any item has, changed with `ItemSetIcon`, where the change made last wins. An app that doesn't know an icon's name shows the tab.
  - **An icon that was once offered stays,** under the name it's kept by, even where the library it's from renames it or drops it, so nobody loses one they picked.
- **Done tasks:** each space shows its done tasks on its page, or hides them, the same for everyone who sees it, shown by default. The Inbox and the Budget always show them.
  - **A space that hides its done tasks** leaves them out of its own page, and out of what unfolds there, for everyone who sees it. A done task stays while something inside it is still to do, or isn't a task. Text, headings, pictures and items that aren't tasks always show. Everywhere else, such as an item's own page, Today, the calendar and Search, done tasks show as in any space. The menu on the space's page changes it, beside its colour. One ticked on the page stays until nobody has done anything there for a few seconds, so a slip can be unticked.
  - **Anyone can look at them for a moment:** a line at the foot of the page says how many it hides, those inside the items on it included, such as "3 done, hidden · Show". Show puts them back where they were, only for whoever presses it, until they hide them again or leave the page. Nothing is stored or sent.
- **The order of spaces** is each person's own, kept in the household so it's the same on all their devices.
- **In the menu,** the shared spaces come first and then the private ones, apart, each in that order. The Budget isn't among them: it has a place of its own, after the Inbox.
- **A link to something a member can't see** stays in the line's text. The household never says what it leads to, and refuses changes to it as it does for something that doesn't exist.

**Why:**
- One rule per container is easier to understand and enforce than permissions on each item.
- In a household of a few people, "shared" means the household.
- An Inbox of its own keeps unfiled captures out of every other view, and every item in one space.
- Unique names keep spaces apart in every list. Checking them only among what each person sees keeps private names private, and sharing always works, as making a space does, so nobody sees two spaces with one name because of it.
- A colour tells spaces apart where their items meet, such as on Today. Storing a name lets the palette change without conversion.
- An icon tells spaces apart in the menu, above all on the iPad's strip, which has no names, where the tab's colour was all there was.
- Done tasks are shown or hidden for a whole space, so everyone who shares it sees the same page, and a long list of chores can stay short without losing the record of what got done. The line keeps an old one within reach, to check it or untick it, without changing the page for the others.
- Archiving tidies the menu without loss, and can be undone. Read-only keeps a restore exact, and counting archived names means restoring never renames.

**Rejected:**
- Visibility for each item: it may be useful later, but adds complexity now.
- Chosen members for each shared space: every change of members sends or removes a whole space on their devices. It can come later as an optional field, where no list means everyone, with no migration.
- Private and shared as two kinds of space: one would have to be copied into the other to share it.
- One private space for each person: it cannot keep projects apart.
- Captures kept in another space with an "unfiled" mark: every view of it would have to leave them out.
- Duplicate names: the owner wants them unique among what each person sees.
- Refusing a create whose name clashes: it would also refuse the items added to it offline.
- Checking a new name against every member's private spaces, or refusing to share a space whose name is taken: both say that a private name exists.
- A space called "Personal" for each person that can't be shared: one more kind of space, with rules of its own, whose name clashes most.
- Deleting a space for good: it cannot be undone. It can come later, beside archiving.
- Looking at hidden done tasks from the space's menu, beside what hides them for everyone: nothing on the page would say that some are hidden, or how many.
- An archived space that can still change: changes nobody sees in any list.
- Colours worked out from the space's id: nobody could choose them, and neighbours could match.
