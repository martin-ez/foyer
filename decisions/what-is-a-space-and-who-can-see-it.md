# What is a space, and who can see what?
Decided in #10, #13, #30, #72, #98, #328, #753, #770, #772, #876, #959, #1032, #1036, #1044, #1081, #1190, #1251 and #1283

**Applies when:** creating, renaming, colouring, archiving or restoring a space, giving one an icon, showing or hiding its done tasks, creating an item or moving it between spaces, deciding which devices receive a change, or designing anything about sharing or privacy.

**Answer:**
- **Spaces decide who sees what.** Every task, event, note and budget item lives in exactly one space, and every member who can see a space can see and edit its items. There are no rules for single items. Moving an item to another space changes who sees it.
- **Four kinds of space:**
  - **The Inbox:** one for each member, private to them, holding their captures until they file them into another space. It is made when they join, has no name, and cannot be created, renamed, deleted or archived.
  - **Personal spaces:** only their owner sees them. A member can have several, each named, such as "Work". Each member gets one named "Personal" on joining. Only the owner can rename, recolour, archive or restore one.
  - **Shared spaces:** every member sees them, including members who join later. Any member can create, rename, recolour, archive or restore one.
  - **The Budget space:** one for the household, which every member sees, as a shared space. The household makes it, named "Budget". It can't be created, renamed, deleted or archived, and holds only budget items and lines (`how-does-the-budget-work.md`).
- **Hidden items:** a member who cannot see an item still sees its stickers, with their contents hidden (`what-is-a-sticker.md`).
- **Calendar pages are the exception:** their ink and typed text are always the whole household's, while the stickers under them keep their own space's visibility. Private handwriting belongs in a personal notebook.
- **Archiving** replaces deleting: a finished space is archived, and can be restored.
  - An archived space and its items leave every list and space picker for everyone, until restored. Everything is kept, and devices keep receiving it, so restoring is instant.
  - It is read-only. The household refuses every change inside it with "This space is archived. Restore it to change it.": changing its items and its list's lines, creating items in it or moving them in or out, changing its items' stickers on any page, making or writing on its pages and its items' pages, and renaming it or showing or hiding its done tasks. In an archived space a member does not see, a change is refused as for any space they do not see.
  - Its items' stickers stay on calendar pages, read-only and fixed, so the calendar keeps its history. The household's ink there can still change around them.
  - Its Google calendar stays in Google, unread and unwritten until restored (`where-do-calendar-events-live.md`).
  - Its name still counts: creating a space with it adds a number, and renaming to it is refused with "An archived space is called “Home”." Restoring never renames.
- **Names,** checked by the household on `SpaceCreate` and `SpaceRename`, and by the app before saving:
  - Trimmed before they are checked or stored.
  - Not blank, and at most 120 Unicode code points. The app stops typing at 120.
  - Unique, ignoring case, among the spaces the member making the change sees: every shared space and their own personal spaces, archived ones included. Other members' personal spaces do not count.
  - A create that clashes is numbered, not refused, since a space made offline can already hold items: the household adds the first free number, as in "Groceries 2", shortening the name to fit 120. The "Personal" space made on joining is numbered the same way.
  - A rename that clashes is refused, and the device undoes it. A space may take its own name in another case. A rename that loses to a later one is not checked.
- **Colours:** each space has a colour, shown as a small tab beside its name wherever items from several spaces meet.
  - **The palette:** eight muted notebook-cover colours, stored by name, in this order: `terracotta`, `sage`, `berry`, `slate`, `ochre`, `plum`, `teal`, `moss`. The names are the contract; how they look is design. An unknown or empty name is drawn neutral grey.
  - **A new space** takes the first colour that no space its creator sees uses, archived ones left out; once all eight are used, the least used, the earliest on a tie. The device sends it in `SpaceCreate`'s `colour`, so a space made offline has it at once. The household stores an empty or unknown colour as the one it works out the same way. The "Personal" space made on joining gets its colour the same way.
  - **Changing it:** whoever can rename a space, and any member for the Budget space. The household refuses names outside the palette, the Inbox (always grey), and archived spaces. Restoring keeps the colour.
  - The Budget space starts ochre, and counts like any space when a new space's colour is worked out.
- **Done tasks:** each space shows its done tasks in its list, or hides them, the same for everyone who sees it, shown by default. Whoever can recolour a space can change it. The household refuses it on the Inbox, whose done tasks always show, on the Budget space, whose bills are never done in its list (`how-does-the-budget-work.md`), and on archived spaces. Restoring keeps it. Text, headings, notes and events never hide (`what-does-a-spaces-list-hold.md`).
- **Storage:** the `spaces` table holds:
  - `id`: a UUID version 7, made by the creating device, or by the server for the Inbox and "Personal" space it makes on joining;
  - `kind`: `inbox`, `personal`, `shared` or `budget`;
  - `owner_id`: the member whose Inbox or personal space it is, empty for shared spaces and the Budget space;
  - `name`, empty for the Inbox;
  - `created_by`, empty for the Budget space, and `created_at`;
  - `archived`, with `archived_at` and `archived_change_id`;
  - `colour`, with `colour_at` and `colour_change_id`, empty for the Inbox.
  - `show_done`, true unless someone hid the space's done tasks, with `show_done_at` and `show_done_change_id`.
- **Changes:** `SpaceCreate`, `SpaceRename`, `SpaceSetColour {space_id, colour}`, `SpaceSetShowDone {space_id, show_done}` and `SpaceSetArchived {space_id, archived}`, through sync. For the name, the colour, whether done tasks show and the archived state, the change made last wins. Devices receive the spaces they see as `Space`, with `archived`, `colour` and `show_done`, and the Budget space with the household's `currency`.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), as `foyer.documents.v1.Space`:
- **A space is an item without a parent,** with a kind (an ordinary space, an Inbox or the Budget), an owner, a colour, and whether it's shared, archived and shows done tasks. Its name is the item's title. Ordinary spaces aren't personal or shared by kind: each starts private, and says whether it's shared.
- **Sharing a private space** shows everyone all of it, and only its owner can. It can go back to private only while nothing is in it. An Inbox is never shared.
- **Joining** gives a member only their Inbox. Nobody starts with a space called "Personal", so a new household has just the Inbox and the Budget until someone makes a space. The ones people have today move over like any other space.
- **Sharing a space whose name another space has numbers it,** as in "Garden 2", for everyone, its owner included. Private spaces the owner can't see count too, so the number can hint that someone has one. For making and renaming a space, names are checked as today.
- **Before a space that holds something is shared,** the app says who will see it, that it can't be undone, and that old drawings the new app doesn't show are shared too. Sharing needs a connection, so the household can answer at once.
- **A new space stays on the device** until it has a name or something is put in it, when it's called "New space" if nobody named it. One left without either is never sent, since the household takes no space without a name.
- **Archiving takes a space's things off the calendar and Today too,** past days included, unlike today's stickers. Search still finds them, marked as archived, and their pages open, read-only as today. What's still to come leaves Google Calendar (`how-does-the-new-app-keep-google-calendar-in-step.md`).
- **Sharing rewrites nothing inside the space.** Its row records when it was shared, and a device that last caught up before then fetches the whole space, without what's deleted.
- **Any member** can rename, recolour, archive or restore a shared space, or show or hide its done tasks, and only its owner a private one, as today.
- **A space that hides its done tasks** leaves them out of its own page, and out of what unfolds there, for everyone who sees it. A done task stays while something inside it is still to do, or isn't a task. Text, headings, pictures and items that aren't tasks always show. Everywhere else, such as an item's own page, Today, the calendar and Search, done tasks show as in any space. The space's toolbar changes it, beside its colour. One ticked on the page stays for a few seconds, as in `how-do-tasks-work.md`.
- **A space can have an icon,** besides its colour: one of those a page or an event can have, or none, as every space starts.
  - **Where it shows:** in the space's colour, in place of its tab, wherever the space has a row or a button of its own, such as the menu, the iPad's strip, search and choosing a space. Small print, such as "in Christmas" under a title, keeps the tab.
  - **Changing it:** whoever can recolour the space, for everyone who sees it. The household refuses it on an Inbox and the Budget, which keep their own marks, and on archived spaces. Restoring keeps it.
  - **It's the item's `icon`,** as any item has, changed with `ItemSetIcon`, where the change made last wins. An app that doesn't know an icon's name shows the tab.
- **The order of spaces** is each person's own, kept in the household so it's the same on all their devices.
- **In the menu,** the shared spaces come first and then the private ones, apart, each in that order. The Budget isn't among them: it has a place of its own, after the Inbox. The boards still show it first in one list of spaces.
- **A link to something a member can't see** stays in the line's text. The household never says what it leads to, and refuses changes to it as it does for something that doesn't exist.
- The Inbox and the Budget keep their fixed rules, but there's no Google calendar for each space.

**Why:**
- One rule per container is easier to understand and enforce than permissions on each item.
- In a household of a few people, "shared" means the household. In today's app a shared space's audience never changes, so sync never sends a space's history to someone new or takes it back from someone removed.
- Several personal spaces keep a person's projects apart.
- An Inbox of its own keeps unfiled captures out of every personal space's views, and every item in one space.
- The calendar is the household's board, like one on the fridge; one shared layer of ink avoids separate boards or layers.
- Unique names keep spaces apart in every list without revealing anyone's private spaces.
- A colour tells spaces apart where their items meet, such as on Today. Storing it lets people choose it and keeps it the same everywhere; storing a name lets the palette change without conversion.
- In the new app, an icon tells spaces apart in the menu, above all on the iPad's strip, which has no names, where the tab's colour was all there was.
- Done tasks are shown or hidden for a whole space, so everyone who shares it sees the same list, and a long list of chores can stay short without losing the record of what got done.
- Archiving tidies lists without loss, and can be undone. Read-only keeps a restore exact, stickers on the calendar keep its history, and counting archived names means restoring never renames.

- In the new app, sharing always works, as making a space does, and nobody sees two spaces with one name because of it. Without a "Personal" space for each person, the names most likely to clash aren't there, and the Inbox is already a private place to start.

**Rejected:**
- Visibility for each item: it may be useful later, but adds complexity now.
- Chosen members for each shared space: every change of members sends or removes a whole space on their devices. It can come later as an optional field, where no list means everyone, with no migration.
- One personal space for each person: it cannot keep projects apart.
- Captures kept in a personal space with an "unfiled" mark: every view of it would have to leave them out.
- A calendar board for each person or space: hopping between boards.
- Transparent ink layers for each space: more scope.
- Duplicate names: the owner wants them unique among what each person sees.
- Refusing a create whose name clashes: it would also refuse the items added to it offline.
- Checking names against every member's personal spaces, but for sharing in the new app: it reveals that a private name exists.
- Refusing to share a space whose name is taken: it says outright that someone has a private space with that name.
- A "Personal" space that can't be shared, in the new app: it would be one more kind of space, with rules of its own.
- A limit of 60 characters, or none.
- Deleting a space for good: it cannot be undone. It can come later, beside archiving.
- An archived space that can still change: changes nobody sees in any list.
- Taking an archived space's stickers off calendar pages: the ink around them would lose its context.
- Colours worked out from the space's id: nobody could choose them, and neighbours could match.
