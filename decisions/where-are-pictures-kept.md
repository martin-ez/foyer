# Where are pictures kept, and how large may they be?
Decided in #917, #1032, #1036, #1041 and #1072

**Applies when:** making, uploading, storing, serving or deleting the files of a picture stuck on a page, or changing their sizes. What a picture's sticker is, is in `what-is-a-sticker.md`.

**Answer:**
- **Two files for each picture,** both JPEG and of the same shape, made by the device from the one picked: the **picture,** at most 1,920 px on its longest side and 1.5 MB, and its **thumbnail,** at most 512 px and 150 KB. Making them anew keeps no metadata, location included, and turns the picture upright.
- **In the household's own database,** in the `image_files` table, which is never synced: `id`, the image's id, a UUID version 7 made by the device; `page_id`, the note's page it was uploaded for; `uploaded_by`, `uploaded_at`; `width` and `height`, the picture's pixels, read from its file; `picture` and `thumbnail`, as blobs; and `unshown_since`, when the last sticker that showed it went, or empty while one does.
- **Pictures take at most 1.5 GB in all** in a household.
- **Uploading** is a call, `foyer.image.v1.ImageService.Upload {image_id, page_id, picture, thumbnail}`, which returns `{}`, sent as binary Protocol Buffers, never JSON.
  - The household refuses it, with a reason, unless the member sees the page, it's a note's page in a space that isn't archived, both files are JPEG of the same shape within their limits, and pictures stay within 1.5 GB.
  - Uploading an image again has no effect, so a device can retry.
  - A device uploads a picture's files once connected, then sends the change that sticks it (`what-is-a-sticker.md`), keeping both until then (`what-do-devices-keep-offline.md`).
- **Fetching:** devices fetch a thumbnail when they show its sticker, and the picture when it's opened, from the household's web addresses for them (`how-do-the-apps-and-the-backend-talk.md`).
- **Deleting:** the household deletes an image's files once no sticker has shown it for 30 days, looking once a day in its alarm: a picture peeled off, one whose page or note was deleted, and one uploaded but never stuck.
- **Backups:** each weekly copy holds every picture, as a file of its own when it's over 64 KB (`how-is-the-households-data-backed-up.md`).

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **A picture is a line of a document,** with its id and size, and its caption as the line's text. Its two files keep the limits above, in the new store's own `pictures` table.
- **A document shows a picture's thumbnail first,** then the picture itself where it's drawn larger than the thumbnail, as on most phones.
- **Whoever sees a line that shows a picture** can fetch its files, and nobody else.
- **Files go 30 days after they were uploaded or later,** once no line shows them. A deleted line counts until it's erased, so Undo brings its picture back too.

**Why:**
- Within Cloudflare's free plan, the database's 5 GB is the only storage the household has; 1.5 GB of pictures, about 3,000 of them, leaves the rest for ink and everything else. A picture and its thumbnail fit in one row, and seeing its page is what lets a member see it, which the household already checks.
- The household's database can hold more than 1 GB. One page of Cloudflare's docs gives a Durable Object 10 GB in one place and 1 GB on the free plan in another, so it was tested on 23 December 2026: a throwaway one on the free plan reached 1.18 GB and still took writes, also after a restart and once Cloudflare had measured its size.
- A phone's photo is several megabytes, with where it was taken: a smaller copy shows as well on a page and opened large on an iPad, and tells nothing more than its pixels. A thumbnail lets a page of stickers show without fetching every picture.
- Binary keeps an upload within the Worker's 10 ms of CPU; JSON would encode the files in base64.
- 30 days keeps Undo working after a picture is peeled off, and changes from devices that were offline, without keeping files nothing shows for good.

**Rejected:**
- An R2 bucket for the files: a second store, with access checks of its own, for what the database holds within the free plan.
- Keeping the picture as picked: its size and its metadata.
- Deleting a picture's files as soon as no sticker shows it: Undo and offline devices would stick a picture that's gone.
