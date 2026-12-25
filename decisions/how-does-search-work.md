# How does search work?
Decided in #36, #1044, #1055, #1056, #1057 and #1170

**Applies when:** changing what Search finds or how it's ranked, what is indexed and when, which models are asked and what they're sent, or asking for a search from somewhere new.

**Answer:**
- **Two searches, in one list.** The device finds the words typed in what it holds, as they're typed and without a connection too. The household finds what's close in meaning, in English and Spanish, and pictures by what they show and say.
- **The list changes once.** The household is asked a third of a second after someone stops typing, and what it finds joins the list once, within two seconds of the last letter or not at all. The best five show, then "Add to your Inbox", then "More results". Nothing moves while a finger is down, or once a result is picked with the arrows.
- **The order:** names that say the words, what the model picked, documents that say the words, then whatever is close enough. Done things come after, and archived ones last. The rule is `bestFirst` in `@foyer/shared`, for every caller.
- **Everyone finds only what they can see,** worked out at the moment of the search, so sharing, moving and deleting count at once.
- **What's indexed:** each document, in pieces, and each picture. Amounts, Budget drafts, ticks, dates, and events of other calendars aren't.
  - One model turns each piece and picture into 768 numbers that say what it means. A second describes each picture in a sentence, which only search uses.
  - A document is indexed once it has rested for an hour, or a day after its first change, and a picture an hour after it's added. Only pieces whose words changed are sent again.
- **The words in each picture are read once,** up to 200 pictures a day, and kept as `words` on the picture's line, apart from its caption. So they reach the devices of whoever sees the picture, and the household's copies.
- **Each search asks twice.** What was typed is compared with every piece the person can see, leaving out what everyday searches have in common. Then the second model picks from the 12 closest, sent what was typed and a few lines of each.
- **The models are Google's EmbeddingGemma 2 and Gemma 4 26B, on Cloudflare's Workers AI.** Numbers from two models are never compared, so a new model has everything indexed again.
- **When a model doesn't answer in time,** search goes on without it.
- **The free 10,000 units cover the last 24 hours,** for the whole account. The household counts its own, and stops indexing at 8,000 to leave some for searches. A search takes about 6, and a picture usually 6 to 8.
- **The index is in the household's own database.** It never reaches devices, is left out of the copies, and is made again after a restore. What was typed or picked is never kept.
- **How good it is, is measured** on a made-up household (`packages/search-benchmark/README.md`), where finding what's wanted counts five times as much as showing nothing when it isn't there. Search scores 83 of 100, and 33 by words alone.

**Why:**
- People rarely remember the words they wrote, and pictures have none that anyone typed. By words alone, search found a fifth of what people looked for.
- A receipt, a label or a letter is often remembered by a word on it, which one sentence about the picture leaves out.
- The owner values finding the thing far more than staying quiet when it isn't there: a stray result costs a glance, while a missed one means the search failed.
- Closeness alone can't tell what's near from what's right. Picking found 57 of 62 things where cutoffs found 43.
- People look for old documents more than for what they've just written, which the words find at once. Waiting for a document to rest sends it once, rather than at every pause.
- Workers AI is free at this size, on the account Foyer already runs on. Cloudflare doesn't keep what it's sent, or train on it.
- Comparing every piece at each search is quick enough for one household, and needs no second store to keep in step.

**Rejected:**
- Gemini Embedding 2: a second company, and it needs billing for Google not to use what it's sent.
- Cutoffs alone, without the second model: quieter, but they find a quarter less.
- 256 numbers for each piece: a third of the room, but they find 37 of 62 rather than 43.
- Keeping the words in pictures from the second model: search scores 80 rather than 83.
- Putting the words read in a picture in its caption: the caption is what someone wrote about it.
- Indexing at each change, or once a night: the first sends the same words over and over, and there's room for more often than the second.
- Vectorize, Cloudflare's store for such numbers: a second store to keep in step with who sees what, with deletes and with restores. It's the way out if the household ever outgrows comparing by itself.
