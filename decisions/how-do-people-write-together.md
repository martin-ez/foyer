# How do people write in the same document at once?
Decided in #51, #1032, #1033 and #1038

**Applies when:** changing who can write in a line, what others see while someone writes, what happens to words that come too late, or sending anything between devices that isn't stored.

**Answer:**
- **One person writes in a line at a time.** The line, or the item's title, is held by the device its person types in, not by the member, so the same member elsewhere can't replace words being typed either. Ticking, moving and opening it stay open to everyone.
  - It's held from when the caret comes in until they leave it, a minute passes without typing, or their connection drops.
  - Deleting it, or turning it into an item, waits until it's free, and nobody is refused (`how-do-devices-stay-in-sync.md`). A program is refused, and told who is writing.
- **Nobody is shown for reading, only for writing.** A line someone writes in shows their words as they type, with their name and caret in the colour the household gave them.
- **Words that come too late are kept,** on a line of their own right under the line, or first inside the item whose title they were, when someone changed it meanwhile. Those of a deleted line go where it was, or to the end of their writer's Inbox when that document is gone, archived or out of their sight. Later words from the same writing go on in that line.
- **Only devices whose member sees the line are told,** the writer's own others included. Nobody learns that someone is writing somewhere they can't see.
- **It goes over the sync connection, and is never stored.** A device sends `Hold`, `Typing`, at most 4 a second, and `LetGo`, and hears `Holds` and `Typed`. It sends `Typing` only while `Company` says that someone could see it.
- **At 33,333 of these a day,** a third of the free plan's 100,000 daily requests, words show only once they're saved, until midnight UTC. Holding goes on.

**Why:**
- Merging edits to the same words is the hard part of writing together. For a household, holding a line avoids it at almost no cost.
- Seeing the words as they're typed makes two people writing one list feel like paper they both write on.
- People stop to think, so a hold lasts a minute. Since late words are kept, a longer one only costs others a wait.
- Each message a device sends is a request against the free plan's daily limit, which previews share. Someone typing for ten minutes a day while someone watches uses about 2,400. Words nobody could see aren't sent.

**Rejected:**
- Merging edits as they're made (operational transformation or a text CRDT): complex.
- The edit made last winning a whole line: it silently loses someone's words.
- A hold lasting until its person leaves the line: one left with the caret in it stays locked.
- Saying who has a document open, or a strip of who is in Foyer and where: messages and design to show that nothing is happening.
- 10 messages a second, which cost too much, or one, which makes what others type jump.
