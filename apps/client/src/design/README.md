# The design

Foyer should feel like paper: quick to scribble on, and never like work. The values are in `tokens.ts` and `colours.ts`, and the parts views are built from are beside them. [The rules for using them](../../AGENTS.md#the-design) are the app's.

- **One screen, repeated.** Everything is a document ([why](../../../../decisions/what-is-an-item.md)). A phone shows one at a time, and a wider screen two or three side by side, each opened from a line in the one before.
- **Things happen on the page.** People add, name and change things in the line itself, not in a form. On a touch screen, what a line needs, such as a date, opens in the keyboard's place, so the page doesn't jump.
- **The place fills things in.** Something added on Today is for today, and something added on a page stays on it. Foyer never reads a date or a place out of what someone types.
- **Paper and ink.** Documents are warm sheets with a faint grain, on a darker desk. Only what lies over a page, such as a card, has a shadow. In the dark, each colour has one counterpart, and nothing changes place or size.
- **Colour means something.** It says which space or place something belongs to, or whose pen ticked it. Red is for now, and for what needs attention.
- **Watercolour marks where you are.** Spaces and the places in the menu have a band of it at the top, and an item only a dab. A habit's runs across its whole row as it's ticked, then stays only at the row's end. Nothing else has paint that runs. However rich the paint, a habit's is only as strong as leaves the words on it easy to read. Foyer paints each one itself, from one mix of paint that the household chooses in Settings.
- **Two typefaces.** Gabarito is for titles, items and controls, and Shantell Sans, which looks written by hand, for longer text.
- **Moves show where things go.** An item grows into its page, and the page shrinks back into it. Nothing bounces, and when a device asks for less motion, everything is in its place at once.
- **Quiet.** Foyer shows a message only when the page can't show what happened ([when](../../../../decisions/when-does-foyer-show-a-message.md)), and what's rarely needed is behind the three dots.
- **It fits the person.** Text follows the size set on the device, up to twice as large, and screen readers are told what the page shows.
