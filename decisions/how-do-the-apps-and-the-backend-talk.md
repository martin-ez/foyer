# How do the apps and the backend talk to each other?
Decided in #6, #62, #917, #1059 and #1247

**Applies when:** adding or changing a message, field or call that the apps, the command line or the backend send or store, or deciding how one of them asks the backend for something or changes household data.

**Answer:**
- **Contracts are Protocol Buffers,** in `packages/shared/proto`, with TypeScript generated for the apps, the command line and the Worker. Buf checks every pull request against `main`:
  - Fields are added, never renumbered, renamed or reused. A removed field's number and name stay reserved.
  - Calls and services are never removed, as an older app may still make them. A whole package goes only once nobody has an app or a command line that uses it, which is the owner's to decide.
- **What someone changes in an app goes through sync** (`how-do-devices-stay-in-sync.md`), even when it looks like a request. The answer is the change made or refused, not a reply.
- **Everything else the apps ask for is a Connect call,** such as connecting Google Calendar, uploading a picture or searching by meaning. Signing in is the exception, since it goes through Google's pages (`how-do-people-sign-in.md`).
- **An iOS Shortcut captures with one call** of its own (`how-does-capture-work.md`).
- **Pictures' files are fetched from plain addresses,** `GET /new/pictures/<picture_id>/picture` and `/thumbnail`, with the session, and kept by the browser for good.
- **Programs have an API of their own,** `foyer.api.v1`, with a Connect service for each root of the command line. It takes a connection's key, never a session (`how-do-programs-connect-to-foyer.md`).
  - It says how things are to the member, such as a title, the date it's on now and a sum, rather than the rows the apps sync. What the member can't see answers as if it didn't exist.
  - A call that changes an item, a space or the Budget is one action, which the household applies as if the member's device had sent it. With the action's id, sending it again does nothing more.
  - Claude's connector, at `/mcp`, makes the same calls, and speaks the Model Context Protocol through its official library.
- **What only the owner's scripts ask for** is plain JSON over HTTP with the `RESTORE_TOKEN` secret, and not a contract, since the scripts and the backend change together (`how-is-the-households-data-backed-up.md`).

**Why:**
- The iPad app is reinstalled at most every 7 days, so it can run behind the backend. Buf's check catches what an older app or stored data can't read.
- Connect's calls are plain HTTP, so they work in browsers, React Native, Workers and the Shortcuts app.
- A change through sync waits in the same offline queue as every other, reaches every device the same way, and is safe to send again.
- A program runs for a moment and has no copy of the household, so it asks for what it needs. With an API of its own, what it's given can stay the same while the apps' contracts change.
- A picture's file never changes, so at a plain address the browser can fetch it into an image and keep it, which a Connect call can't.

**Rejected:**
- TypeScript types checked at runtime with a library such as Zod, or plain HTTP endpoints: nothing checks that older apps still match.
- Calls for the apps' own actions, such as adding a task: queueing offline and sending again would be built twice.
