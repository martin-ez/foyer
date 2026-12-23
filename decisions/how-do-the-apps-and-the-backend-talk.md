# How do the apps and the backend talk to each other?
Decided in #6, #22, #62, #917, #1038, #1045 and #1051

**Applies when:** adding or changing a message, field or call the apps and the backend send or store, or deciding how an app asks the backend for something or changes household data.

**Answer:**
- **Contracts are Protocol Buffers,** in `.proto` files in `packages/shared/proto`. protobuf-es generates the TypeScript for the iPad app, the web app and the Worker. On every pull request, Buf checks them with its standard lint rules, its formatting and a breaking-change check against `main`, which enforces:
  - Fields are added, never renumbered, renamed or reused.
  - A removed field's number and name stay reserved; the name counts because calls can travel as JSON.
  - Calls, services and packages are never removed, as an older app may still make them.
- **Calls use Connect RPC,** for what happens outside a household's sync, such as signing in, connecting Google Calendar, search, uploading images and the backend's status. They are declared as services beside the messages, giving the apps a typed client and the Worker a typed handler, and travel as plain HTTP POST, in JSON or binary.
- **Changes to household data go through sync** (`how-do-devices-stay-in-sync.md`), even when they look like a request, such as a capture in the app. The answer is the change committed or refused, not a reply.
  - The one exception is a capture from an iOS Shortcut, `foyer.capture.v1.CaptureService.Capture`, which the household turns into a change as if the member's device had pushed it (`how-does-capture-work.md`).
- **What only the owner's scripts ask for** is plain JSON over HTTP, with the `RESTORE_TOKEN` secret, and not a contract, since the scripts and the backend change together: `POST /restore`, `POST /convert` and `POST /switch`. Each answers one short step, which the script asks for again until it's done.
- **Pictures' files are fetched from web addresses,** `GET /images/<image_id>/thumbnail` and `GET /images/<image_id>/picture`, with the session's cookie on the web or its bearer token on the iPad: the one exception to calls using Connect. They answer the JPEG with `Cache-Control: private, max-age=31536000, immutable`, and 404 when there's no such image or the member doesn't see its page. Uploading them is a call, `foyer.image.v1.ImageService.Upload`, in binary (`where-are-pictures-kept.md`).

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **Its contracts are in `foyer.documents.v1`,** and its addresses under `/new`.
- **Uploading a picture** is `foyer.documents.v1.PictureService.Upload {picture_id, picture, thumbnail}`, and its files are at `/new/pictures/<picture_id>/picture` and `/thumbnail`, for whoever sees a line that shows it.
- **The usage of the free plan** is `foyer.documents.v1.UsageService.GetUsage` (`how-does-foyer-show-its-use-of-the-free-plan.md`).

**Why:**
- The iPad app is reinstalled at most every 7 days, so it can run behind the backend. The breaking-change check catches what an older app or stored data cannot read.
- The binary encoding keeps strokes compact: about 1 KB each (#4).
- Connect's calls are plain HTTP, so they work in browsers, React Native, Workers and the Shortcuts app.
- A change through sync waits in the same offline queue as every other, reaches every device the same way, and is safe to resend.
- A picture's file never changes once kept, so a plain address lets the browser fetch it into an image and keep it, which a Connect call can't.

**Rejected:**
- TypeScript types checked at runtime with a library such as Zod: JSON makes strokes larger, nothing checks that older apps still match, and other languages need their own copy.
- Plain HTTP endpoints: every client call and error written by hand, and nothing checks older apps.
- Calls for the apps' own actions, such as a capture in the app: offline queueing and resending built a second time.
