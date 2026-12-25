# How is typed text stored?
Decided in #764, #1032, #1036, #1040, #1041 and #1104

**Applies when:** storing, editing or drawing text, links or pictures in a document, or adding a kind of line or a mark.

**Answer:**
- **Text is lines in an item's document,** `foyer.documents.v1.Line`, in one order with its items (`what-is-an-item.md`). A line is text, a heading, a small heading, a bullet, a number or a picture, whose caption is its text. It has no level, and numbers are drawn, not stored.
- **A line's text** is at most 10,000 Unicode code points. It holds only `**bold**`, `*italic*`, `***both***` and links, written `[words](address)`, with those characters escaped anywhere else. The household refuses text it wouldn't write that way.
- **A link** goes to a web or mail address, or to an item, as `item:` and its id. An item's link has no words of its own: the app shows the item's title, underlined in its space's colour. It's never a card. On a line of its own, it has the item's mark too, and can be ticked, which ticks the item itself.
  - Deleting a link leaves the item. Opening one isn't going a level deeper: Back returns to the document with the link.
  - A link to an item that was deleted and one its reader can't see say the same, "Private or deleted".
- **An app keeps a kind of line or a mark it doesn't know,** and shows its words, so an app that's behind never loses what a newer one wrote.
- **Text becomes an item** when it's made a task, given a date, linked to, or opened and written in, and turns back once it's emptied (`what-is-an-item.md`).
- **A new line copies the task, bullet or number before it,** and is text after anything else.
- **Words are saved** after a second's pause, at least every 10 seconds of typing, on leaving the line, and when the app goes out of sight.
- **The rules that turn what someone does into changes** are in `@foyer/shared`, not in the app's screens, so programs use the same ones.

**Why:**
- Marks written as Markdown keep text simple and portable, and one way of writing each line lets the household check it.
- A kind for each line makes switching it easy. Levels would add a field that every line has to show and edit.
- Every message counts against the free plan's daily requests, so typing is saved on a pause.

**Rejected:**
- Notion's columns and databases: complexity Foyer doesn't need.
- Line numbers for the order: inserting renumbers the rest, and offline inserts clash.
- Sending text on every key.
