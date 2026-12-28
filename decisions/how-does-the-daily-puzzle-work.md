# How does the daily puzzle work?
Decided in #1512, #1564, #1565 and #1568

**Applies when:** changing how the puzzle is played, made, explained, solved or shown, what the household keeps of it, or adding another game.

**Answer:**
- **It's a place to pick a small game,** each done in a few minutes. Each has its own picture, and one puzzle a day that's the same for everyone and changes at midnight where the household is. Only the day's own can be opened, but one still open at midnight stays, and solving it ticks the day it's from.
- **Solving any one of them ticks the day,** and the others can still be solved after it. They add nothing to the count or the quilt, and no game counts its own days.
- **Its page lists the games,** and says which are started on this device and which are solved. A past day picked in the quilt says which were solved then.
- **It's the first of each member's habits** (`how-do-habits-work.md`), and solving a game is what ticks it. It counts and has its pieces in the quilt as any habit. Nobody ticks it by hand, and it can't be changed, moved, dated or deleted. It has no document, so Search, links, Today and the calendar leave it out. No other member receives it, or hears whether someone solved theirs.
- **Yarn is a board of yarn to untangle** by sliding its rows and columns. It's solved once each yarn joins its two buttons and no two colours cross. Every puzzle can be solved in three slides, and in no fewer. A slide counts each time another row or column moves, so sliding the same one on doesn't count again, but for the cat, which walks each time.
- **Yarn gets harder through the week:** a plain board of three by three on Monday and of four by four on Thursday, with the days after each adding a twist. The five twists take turns, each once a week and on another day the next week.
- **Hand-me-downs is a few words joined by arrows,** each carrying one letter from the word it leaves to the word it points at. A word's other letters keep their order, and the new one goes anywhere among them. A letter that was handed over can't be handed on. It's solved once every arrow carries a letter and every word is a real word other than the one it was.
- **Its puzzles have one answer among common words,** and a rarer word counts too, if it's real and all the others still work. Ten boards arrange the words, each on its own day of the week, and they get harder from Monday to Sunday. They only change how the letters flow, never the rule.
- **They're in English, and one day in ten, by chance, in Spanish,** without accents. The app's own words stay in English.
- **Blanket is a board of numbered squares to cover with striped cloths.** A number says how many cloths go there, and counts down as they're laid. It's finished once every cloth lies and no number is left. Cloths never turn, and one let go of where it doesn't fit goes back. Each puzzle has one answer, though two cloths that look the same can swap places.
- **Blanket gets harder through the week too:** from five cloths on four by four squares on Monday to eight on five by five on Sunday. Every day but Monday and Thursday has a twist, in turns: the cat hides two of the numbers, the ribbon ties two patches together, and the scissors cut a long cloth in two.
- **A blanket is made by laying cloths at random and counting them.** It's kept if it has one answer and is as hard as its day asks. That's how many times someone who laid its cloths at random, wherever they still fit, would have to start to finish it once. It's never shown.
- **While playing there's only the board,** in the middle of the page and with the whole width of a wide window. No time, count or score shows. How it went, such as how many slides it took, is said only at the end.
- **How to play is explained once for each game,** the first time, and each of its twists the first time it comes. A question mark shows it again. What a member had explained is kept by the household, so it isn't explained again on their next device.
- **Each device makes the day's puzzle from the date,** which is the seed of its random numbers, by one rule in `@foyer/shared`. Nothing is asked of the household, and no puzzle is stored there or sent. The device makes those of the next seven days ahead, while nobody is touching it, and keeps them: today's of every game first, then tomorrow's.
- **The same day gives the same puzzle, always.** The random numbers are Foyer's own, and only whole numbers decide. A new way of making puzzles, or a change to the words they're made of, starts from a day at least two weeks after its release, and the days before keep the old one.
- **The words of Hand-me-downs come with the app,** and are only loaded to make its puzzles. They're the words of open dictionaries, sorted by how often people use them. Puzzles are made of the common ones, without names or rude and grim words. The lists have a licence of their own, which their sources ask for ([where they come from](../packages/shared/src/words/README.md)).
- **A solved day keeps the finished board of each game,** beside its one tick. The household checks only that it's a board, not that it's solved. Another game solved that day joins the tick, whichever arrives first. A second answer for the same game does nothing.
- **A board left halfway stays on its device,** one for each game, until its day ends or its member signs out.
- **A new game changes no other game.** It brings its puzzles, its board, its instructions and what a finished board is. The page, the list, the ticks and what's kept on the device are shared.

**Why:**
- A puzzle that ends in a few minutes, the same for everyone in the household, is something to do each day and to talk about. A clock or a score would make it a contest.
- Several games give a choice, but it's one small moment of the day, so one of them is enough.
- Nothing can untick the daily puzzle, so a game solved on a device that was offline is never dropped for another that arrived first.
- With one answer among common words, a puzzle of words can be worked out rather than guessed, and people who compare theirs mostly found the same words. A rarer word that works is a good find, so it counts.
- A day in Spanish now and then is a surprise. Choosing the language would give two people different puzzles on the same day.
- Made from the date, puzzles never run out, work offline, and cost the household nothing.
- Apps can be a week older than the backend (`how-do-changes-reach-the-household.md`), so a change that started at once would give two people different puzzles on the same day.
- Yarn and Hand-me-downs can have several answers, so a member's other devices can't work out which one they found.
- The answer isn't worth checking: only its member sees it, and there's nothing to win.

**Rejected:**
- A habit for each game: solving one would leave the others undone.
- A tick for each game: a day of a habit has one, which the count, the quilt and the command line rely on.
- Keeping only which games were solved: a finished board couldn't be shown on another device.
- Days in a row for each game: missing one would feel like losing something.
- A list of puzzles shipped with the app: it runs out or starts over, and is a file of thousands to look after.
- Asking a dictionary on the internet whether a word is real: the puzzle couldn't be played offline.
- Making them on the backend each night: it takes more computing than the free plan allows at once, and a device that was offline would have none.
- Storing each day's puzzle in the household: the day already says which it is.
- Syncing every slide, to go on with a puzzle on another device: many changes for a game of a few minutes.
- Remembering on each device what was explained: every new one would explain it all again.
- Working out what was explained from the days solved: a puzzle opened and never solved would be explained every time.
- Keeping only that Blanket was finished, as it has one answer: once the way of making puzzles changes, no device could make that answer again.
- Keeping every slide of the answer: nothing shows them, and there's no limit to how many there are.
