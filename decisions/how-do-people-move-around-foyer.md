# How do people move around Foyer?
Decided in #336, #359, #334, #355, #446 and #447

**Applies when:** building a view, a way into or out of one, or anything that used to sit on the bar, such as the account menu, the sync status, making a space or the archived spaces.

**Answer:** Each place has a card, in one row, and every view is its card grown to fill the screen. There's no bar.
- **The row:** the Calendar, the Inbox, then each space: the shared spaces, then the member's own personal spaces, each in the order they were made, so a new space goes at the end. The order is worked out, with nothing stored. Archived spaces have no card.
- **Out:** every view's title is the handle back to the row. Tapping it, or pulling it down, shrinks the view into its card while the other cards come in around it. A pull follows the finger, goes on once it's pulled far enough and springs back if let go early (`when-does-what-people-see-change.md`).
- **In:** tapping a card, or spreading two fingers on it, grows it into its view while the others move away. Close goes back into the view the cards were opened from.
- **Along:** on a phone the cards are one row to swipe through, with their names under it to jump to one. On a wider screen they're all in view at once.
- **Today is the Calendar on today's day,** not a place of its own: its title says Today, and it shows the overdue tasks and, on a phone, the event on now or starting soon. Any other day lists only that day's tasks, with the Today button to come back.
- **The Calendar's papers on a phone:** the day's list is the desk, on every day, and never moves. The day's page, its week and its month wait in a pile in the bottom-left corner, on the capture button's row, and one at a time lies over the list, its own title row in place of the list's. Tapping the pile fans it out across the width, the capture button stepping aside, and tapping a card lays its paper; holding the pile fans it out under the finger, which lifts the card it slides to, and swiping up lays its paper, in one motion. Panning a paper down from its top pulls it off, back into the pile. The list and its papers share one day: moving along a paper moves the list's day, and tapping a day on the week or the month puts the paper back, on that day's list. Swiping the list sideways moves a day. A wide screen shows a day, a week or a month with the switch between them instead.
- **Each view keeps its state** while another is in front: the Calendar's day, week or month, a space's list or notebook, an open item.
- **Where Foyer opens:** on the Calendar on today whenever it starts, and where it was left when coming back while it's still running, the Calendar's card included: it reopens on the day, week or month it was left on, with the paper that lay over a phone's list. Nothing is stored for either. On the web each card's view has its own address, `/calendar`, `/inbox` or `/spaces/<id>`, and the Calendar's says what it shows, such as `/calendar?span=week&date=2026-11-30`, or `/calendar?paper=day` for today's page over a phone's list, so reloading keeps the place. `/calendar` alone is today's day, and `/`, `/today` and any address Foyer doesn't know open it too. Coming back from connecting Google Calendar returns to the view it left from, the Calendar's day, week or month included.
- **What was on the bar:**
  - The Capture button is in a corner of every view, but on a wide screen at the foot of the list beside a page.
  - The member's chip, in a corner of the view of all the cards, opens the account menu: signing out, Google Calendar, the backend's status and Shortcuts. How the device stands with the household sits beside it, with what isn't saved yet.
  - New space, among the cards, asks for the space's name and whether it's shared or personal, and brings its card forward.
  - Archived, among the cards (at the end of the names on a phone), lists the archived spaces, to open one read-only or to restore it. Archiving a space leaves its view read-only in front, with Restore.

Not built yet: Usage in the account menu (#367), and the Capture button at the foot of the Calendar's lists (#364).

**Why:** Foyer is paper, and the cards are its notebooks and calendars laid side by side: picking one up and putting it back down is easier to learn than a bar of destinations, and shows where each view lives. Working the order out keeps a space's place the same on every device with nothing to sync. Opening on today gives the household one starting point, and one card for the Calendar keeps today a tap from every week and month; keeping the place while Foyer runs, and in the web's address, means nobody loses where they were. Moving the account and the sync status among the cards keeps every view free for its paper. On a phone's one screen, the day's list stays put as the desk, and the other papers lie on it and go back to the pile in the corner, as paper on a table does, so the list is never lost under a switch.

**Rejected:**
- A switch between a day, a week and a month in a phone's title row, and a line there opening the day's page (#447): they crowded the title row, and the line didn't feel like paper.
- Today and the Calendar as two cards (#446): Today was the Calendar's day under another name, and two cards showed the same day twice.
- The Calendar opening on this week each time its card is opened: once it holds Today, it opens on today when Foyer starts and keeps where it was left.
- A first screen chosen on each device, between today's day page, the Today list and an Overview (#34's experiment): one starting place is simpler, and Today holds what the Overview did.
- An order of the spaces each member arranges, stored for them: it can come later as an optional field, with no migration.
