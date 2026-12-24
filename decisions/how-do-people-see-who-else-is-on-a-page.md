# How do people see who else is on a page?
Decided in #15, #51, #58, #341, #769, #1032, #1038 and #1053

**Applies when:** showing who else is in Foyer or writing in a line, changing how a person is shown live, or sending anything short-lived between devices that is not stored.

**Answer:**
- **Nobody is shown for reading, only for writing:** a line someone writes in shows their words and caret as they type, in their colour, which the household gives each member as they join.
- **Devices hear who is writing in which line,** as `Holds {lines[]}`, the whole list each time it changes, and what they type there, as `Typed {line_id, member_id, text, caret}`, wherever they are in the app. How a line is held is in `how-is-typed-text-stored.md`.
- **Only devices whose member sees the line** are told, the writer's own other devices included. Nobody learns that someone is writing somewhere they cannot see.
- **A device sends** `Hold {line_id}`, `Typing {line_id, text, caret}`, at most 4 a second, and `LetGo {}`. It sends `Typing` only while someone could see it: `Company {others, own}` says whether other members or other devices of its own are connected.
- **Daily limit:** every `Hold` and `Typing` counts. At 33,333, a third of the free plan's 100,000 daily requests, `LiveLimit {}` tells every device, words show once they're saved, and holding goes on, until midnight UTC.
- **All of it goes over the sync connection** (`how-do-devices-stay-in-sync.md`). The household keeps it with the connections, never stored, but for the day's count, in `live_updates`.

**Why:**
- Seeing the words as they're typed makes two people writing one list feel like paper they both write on.
- Each message a device sends is one request against the free plan's 100,000 a day, shared with the preview; messages from the household, and keep-alives the runtime answers, are free (#4). Someone typing for ten minutes a day with someone else watching uses about 2,400, under 3% of a day (#58).
- A device alone sends nothing, so requests are spent only when someone can see them.
- State kept with the connection survives the household sleeping; storing it would cost a write for something stale within a second.

**Rejected:**
- Saying who has a document open (#1038): it costs messages each time someone opens one, to show that nothing is happening.
- A strip of who is in Foyer and where: more to design and show.
- Google profile photos: a photo address stored for each member.
- 10 messages a second, too costly; or one, which makes what others type jump (#58).
- Counting open connections, which overstates who is there after drops (#4).
- Keeping the day's count only in memory, lost whenever the household sleeps.
