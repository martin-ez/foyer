# Where are pictures kept, and how large may they be?
Decided in #917, #1032, #1036, #1041, #1072, #1053 and #1062

**Applies when:** making, uploading, storing, serving or deleting the files of a picture, or changing their sizes.

**Answer:**
- **A picture is a line of a document,** with its id and size, and its caption as the line's text (`how-is-typed-text-stored.md`).
- **Two files for each picture,** both JPEG and of the same shape, made by the device from the one picked: the **picture,** at most 1,920 px on its longest side and 1.5 MB, and its **thumbnail,** at most 512 px and 150 KB. Making them anew keeps no metadata, location included, and turns the picture upright.
- **In the household's own database,** in the `pictures` table, which is never synced.
- **Pictures take at most 1.5 GB in all** in a household.
- **Uploading** is a call, `foyer.documents.v1.PictureService.Upload {picture_id, picture, thumbnail}`, sent as binary Protocol Buffers, never JSON.
  - The household refuses it, with a reason, unless both files are JPEG of the same shape within their limits, and pictures stay within 1.5 GB.
  - Uploading a picture again has no effect, so a device can retry.
  - A connected program uploads with `foyer.api.v1.LineService.UploadPicture`, in binary too and with the same limits and refusals, then adds the line with `AddPicture` (`how-does-the-command-line-work.md`).
  - A device uploads a picture's files once connected, then sends the change that adds its line, keeping both until then (`what-do-devices-keep-offline.md`).
- **A document shows a picture's thumbnail first,** then the picture itself where it's drawn larger than the thumbnail, as on most phones. Devices fetch them from the household's web addresses for them (`how-do-the-apps-and-the-backend-talk.md`).
- **Whoever sees a line that shows a picture** can fetch its files, and nobody else.
- **Files go 30 days after they were uploaded or later,** once no line shows them. A deleted line counts until it's erased, so Undo brings its picture back too.
- **Backups:** each weekly copy holds every picture, as a file of its own when it's over 64 KB (`how-is-the-households-data-backed-up.md`).

**Why:**
- Within Cloudflare's free plan, the database's 5 GB is the only storage the household has; 1.5 GB of pictures, about 3,000 of them, leaves the rest for everything else. A picture and its thumbnail fit in one row, and seeing its line is what lets a member see it, which the household already checks.
- The household's database can hold more than 1 GB. One page of Cloudflare's docs gives a Durable Object 10 GB in one place and 1 GB on the free plan in another, so it was tested on 23 December 2026: a throwaway one on the free plan reached 1.18 GB and still took writes, also after a restart and once Cloudflare had measured its size.
- A phone's photo is several megabytes, with where it was taken: a smaller copy shows as well opened large on an iPad, and tells nothing more than its pixels. A thumbnail lets a page show without fetching every picture whole.
- Binary keeps an upload within the Worker's 10 ms of CPU; JSON would encode the files in base64.
- 30 days keeps Undo working after a picture is deleted, and changes from devices that were offline, without keeping files nothing shows for good.

**Rejected:**
- An R2 bucket for the files: a second store, with access checks of its own, for what the database holds within the free plan.
- Keeping the picture as picked: its size and its metadata.
- Deleting a picture's files as soon as no line shows it: Undo and offline devices would show a picture that's gone.
