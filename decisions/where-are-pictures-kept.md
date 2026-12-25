# Where are pictures kept, and how large may they be?
Decided in #917, #1033, #1041 and #1072

**Applies when:** making, uploading, storing, serving or deleting the files of a picture, or changing their sizes.

**Answer:**
- **A picture is a line of a document,** with its size, and its caption as the line's text (`how-is-typed-text-stored.md`).
- **It has two files, both JPEG and of the same shape,** which the device makes from the one picked: the picture, at most 1,920 px on its longest side and 1.5 MB, and its thumbnail, at most 512 px and 150 KB. Making them anew keeps no metadata, location included.
- **They're in the household's own database,** never synced, and take at most 1.5 GB in all. The household refuses files that break these limits.
- **A device uploads the files, then sends the change that adds the line.** Uploading one again has no effect, so it can retry. A program does the same with calls of its own.
- **A document shows the thumbnail first,** then the picture where it's drawn larger, as on most phones. Devices fetch both from plain addresses (`how-do-the-apps-and-the-backend-talk.md`).
- **Whoever sees a line that shows a picture** can fetch its files, and nobody else.
- **Files go once no line shows them,** 30 days after they were uploaded at the earliest. A deleted line counts until it's erased, so Undo brings its picture back too.

**Why:**
- On Cloudflare's free plan, the database's 5 GB is the only storage the household has. 1.5 GB is about 3,000 pictures, and leaves the rest for everything else. Cloudflare's docs disagree on whether one database may pass 1 GB on that plan. One did in a test on 23 December 2026, and still took writes at 1.18 GB.
- A phone's photo is several megabytes, and says where it was taken. A smaller copy shows as well, and tells nothing more than its pixels.
- Uploads are binary to stay within the Worker's 10 ms of CPU, since JSON would encode the files in base64.
- 30 days keeps Undo and changes from offline devices working, without keeping files nothing shows for good.

**Rejected:**
- An R2 bucket for the files: a second store, with access checks of its own, for what the database holds within the free plan.
- Keeping the picture as it was picked: its size and its metadata.
- Deleting the files as soon as no line shows them: Undo and offline devices would show a picture that's gone.
