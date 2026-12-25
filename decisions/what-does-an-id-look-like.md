# What does an id look like?
Decided in #54 and #106

**Applies when:** giving anything stored or sent an id, or comparing or sorting ids.

**Answer:**
- **Every id is a UUID version 7, as a lowercase string,** such as `019a8f4e-5c00-7a3b-8c4d-1e2f3a4b5c6d`, made with `newId()` from `@foyer/shared`.
- **Whoever creates a thing makes its id.** Devices make the ids of what they create, even offline, and the household those of what it makes, such as members and what comes from Google or a program.
- **Ids sort by when they were made,** by their maker's clock. Those from one device keep the order it made them in, even within a millisecond or after its clock goes back.

**Why:**
- They're unique without asking the household, so devices can create things offline and send them again safely.
- In the order they were made, they keep SQLite's indexes compact.
- When two changes set a value at the same moment, the larger id wins, so a change made on top of another needs the larger one.

**Rejected:**
- Numbers counted by the household: nothing could be created offline.
- Random UUIDs (version 4): they scatter inserts across indexes.
- 16 raw bytes: they save about 20 bytes each, and are hard to read in logs.
