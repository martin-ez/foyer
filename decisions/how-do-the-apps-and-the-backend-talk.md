# How do the apps and the backend talk to each other?
Decided in #6, #22, #62, #917, #1038, #1045, #1051, #1053, #1059, #1060, #1061, #1246, #1247 and #1056

**Applies when:** adding or changing a message, field or call that the apps, the command line or the backend send or store, or deciding how one of them asks the backend for something or changes household data.

**Answer:**
- **Contracts are Protocol Buffers,** in `.proto` files in `packages/shared/proto`, the app's in `foyer.documents.v1`. protobuf-es generates the TypeScript for the iPad app, the web app and the Worker. On every pull request, Buf checks them with its standard lint rules, its formatting and a breaking-change check against `main`, which enforces:
  - Fields are added, never renumbered, renamed or reused.
  - A removed field's number and name stay reserved; the name counts because calls can travel as JSON.
  - Calls and services are never removed, as an older app may still make them.
  - A whole package goes only once no app or command line that anyone still has uses it, which is the owner's to decide. The pull request that removes it names it in `packages/shared/buf.yaml`, and the check still refuses everything else. The paper app's packages went this way.
- **Calls use Connect RPC,** for what happens outside a household's sync, such as signing in, connecting Google Calendar, uploading pictures, searching by meaning (`how-does-search-work.md`) and the usage of the free plan. They are declared as services beside the messages, giving the apps a typed client and the Worker a typed handler, and travel as plain HTTP POST, in JSON or binary.
- **Changes to household data go through sync** (`how-do-devices-stay-in-sync.md`), even when they look like a request. The answer is the change committed or refused, not a reply.
  - The one exception is a capture from an iOS Shortcut, `foyer.capture.v1.CaptureService.Capture`, which the household turns into a change as if the member's device had pushed it (`how-does-capture-work.md`).
- **Connected programs, such as the command line, have an API of their own,** `foyer.api.v1`: a Connect service for each root of the command line, with a call for each of its commands, such as `foyer.api.v1.AuthService.GetStatus` for `foyer auth status`. It takes a connection's key, never a session, and answers plain JSON too (`how-do-people-sign-in.md`, `how-does-the-command-line-work.md`).
  - Claude's connector, at `/mcp`, makes the same calls within the Worker for each command it runs. Its own messages are the Model Context Protocol's, read and written with its official library, `@modelcontextprotocol/server`.
  - A call without a key that works fails as unauthenticated. Once the connections' share of the day, or the household's own limit, is used up, it fails as resource exhausted, with `Retry-After`.
  - It says how things are to the member it acts for, such as a title, a date it's on now and a sum, rather than the rows the apps sync. What the member can't see is as if it didn't exist, with the same answer for both.
  - A call that changes something is one action, which the household applies as if the member's device had sent it. It carries the action's id, which the program makes, so sending it again does nothing more.
- **What only the owner's scripts ask for** is plain JSON over HTTP, with the `RESTORE_TOKEN` secret, and not a contract, since the scripts and the backend change together: `POST /restore` and `POST /copy`. Each answers one short step, which the script asks for again until it's done.
- **Pictures' files are fetched from web addresses,** `GET /new/pictures/<picture_id>/thumbnail` and `/picture`, with the session's cookie on the web or its bearer token on the iPad: the one exception to calls using Connect. They answer the JPEG with `Cache-Control: private, max-age=31536000, immutable`, and 404 when there's no such picture or the member sees no line that shows it. Uploading them is a call, `foyer.documents.v1.PictureService.Upload {picture_id, picture, thumbnail}`, in binary (`where-are-pictures-kept.md`).
- **The backend's addresses for the app** are under `/new`, and the app's own pages are not.

**Why:**
- The iPad app is reinstalled at most every 7 days, so it can run behind the backend. The breaking-change check catches what an older app or stored data cannot read.
- Connect's calls are plain HTTP, so they work in browsers, React Native, Workers and the Shortcuts app.
- A change through sync waits in the same offline queue as every other, reaches every device the same way, and is safe to resend.
- A program that runs for a moment has no copy of the household to keep in step, so it asks for what it needs rather than syncing (#1059). Apart from the apps' contracts, what it's given can stay the same while they change.
- A picture's file never changes once kept, so a plain address lets the browser fetch it into an image and keep it, which a Connect call can't.

**Rejected:**
- TypeScript types checked at runtime with a library such as Zod: nothing checks that older apps still match, and other languages need their own copy.
- Plain HTTP endpoints: every client call and error written by hand, and nothing checks older apps.
- Calls for the apps' own actions, such as adding a task: offline queueing and resending built a second time.
