# How does the daily puzzle work?
Decided in #1512

**Applies when:** changing how the puzzle is played, made, explained, solved or shown, what the household keeps of it, or adding another game.

**Answer:**
- **Everyone has one puzzle a day:** a board of yarn to untangle, in a few minutes, by sliding its rows and columns. It's the same one for everyone, and changes at midnight where the household is. Only the day's own can be opened, but one still open at midnight stays, and solving it ticks the day it's from.
- **It's the first of each member's habits** (`how-do-habits-work.md`), and solving it is what ticks it. It counts and has its pieces in the quilt as any habit. Nobody ticks it by hand, and it can't be changed, moved, dated or deleted. It has no document, so Search, links, Today and the calendar leave it out. No other member receives it, or hears whether someone solved theirs.
- **It's solved** once each yarn joins its two buttons and no two colours cross. Every puzzle can be solved in three slides, and in no fewer. A slide counts each time another row or column moves, so sliding the same one on doesn't count again, but for the cat, which walks each time.
- **The week gets harder:** a plain board of three by three on Monday and of four by four on Thursday, with the days after each adding a twist. The five twists take turns, each once a week and on another day the next week.
- **While playing there's only the board,** in the middle of the page and with the whole width of a wide window. No time, count or score shows. How many slides it took is said only at the end.
- **How to play is explained once,** the first time, and each twist the first time it comes. A question mark shows it again. What a member had explained is kept by the household, so it isn't explained again on their next device.
- **Each device makes the day's puzzle from the date,** which is the seed of its random numbers, by one rule in `@foyer/shared`. Nothing is asked of the household, and no puzzle is stored there or sent. The device makes those of the next seven days ahead, while nobody is touching it, and keeps them.
- **The same day gives the same puzzle, always.** The random numbers are Foyer's own, and only whole numbers decide. A new way of making puzzles starts from a day at least two weeks after its release, and the days before keep the old one.
- **A solved day keeps its board,** beside its tick, and how many slides it took. The household checks only that it's a board, not that it's solved. A second answer for a day does nothing.
- **A board left halfway stays on its device,** until its day ends or its member signs out.

**Why:**
- A puzzle that ends in a few minutes, the same for everyone in the household, is something to do each day and to talk about. A clock or a score would make it a contest.
- Made from the date, puzzles never run out, work offline, and cost the household nothing.
- Apps can be a week older than the backend (`how-do-changes-reach-the-household.md`), so a change that started at once would give two people different puzzles on the same day.
- A puzzle can have several answers, so a member's other devices can't work out which one they found.
- The answer isn't worth checking: only its member sees it, and there's nothing to win.

**Rejected:**
- A list of puzzles shipped with the app: it runs out or starts over, and is a file of thousands to look after.
- Making them on the backend each night: it takes more computing than the free plan allows at once, and a device that was offline would have none.
- Storing each day's puzzle in the household: the day already says which it is.
- Syncing every slide, to go on with a puzzle on another device: many changes for a game of a few minutes.
- Remembering on each device what was explained: every new one would explain it all again.
- Working out what was explained from the days solved: a puzzle opened and never solved would be explained every time.
- Keeping every slide of the answer: nothing shows them, and there's no limit to how many there are.
