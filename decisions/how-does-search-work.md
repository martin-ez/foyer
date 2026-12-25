# How does search work?
Decided in #1055, #1170, #1056, #36 and #1057

**Applies when:** changing what Search finds or how it's ranked, what is indexed and when, which models are asked and what they're sent, or asking for a search from somewhere new.

**Answer:**
- **Two searches, in one list.** The device finds the words typed in what it holds, the words in pictures included, as they're typed. The household finds what's close in meaning, in English and Spanish, and in pictures by what they show and what they say.
- **The list changes once.** What the words find shows at each letter. A third of a second after someone stops typing, the app asks the household, and what it finds joins once, by the same rule. The best five show, then "Add to your Inbox", then "More results" for the rest. Those two wait for the list to settle, which takes two seconds from the last letter at most: an answer that comes later is dropped. Nothing moves while a finger is down, or once a result is picked with the arrows. Without a connection, only the words are searched, and Search says so.
- **The call** is `foyer.search.v1.SearchService.Search {typed, limit, with_words}`. It answers up to 50 results, best first, each with its `item_id`, the `line_id` that matches best, or none for its title, the `source` that matched, words or a picture, and whether a model `picked` it. `with_words` also finds what says the words, for a caller that holds nothing, such as the command line.
- **Everyone finds only what they can see,** their own private spaces and Inbox included. The household works that out from who is signed in, at the moment of the search, so sharing, moving and deleting count at once.
- **Each document is indexed in pieces:** its title, then its lines, with a new piece at each heading and about every 900 letters. A model turns each piece, and each picture, into 768 numbers that say what it means. A second model describes each picture in one sentence of English, which only search uses.
  - **Not indexed:** amounts, Budget drafts, ticks, dates, and events of other calendars. Ink joins when it returns.
- **The words in each picture are read once,** by the model that describes it, an hour after it's added, or once it's brought back if it was deleted by then.
  - **Up to 200 pictures a day,** by UTC, so that a day of adding many leaves room for searches. The rest wait for the next day. Settings shows how many were read (`how-does-foyer-show-its-use-of-the-free-plan.md`).
  - **They're kept as `words` on the picture's line,** as they're written, with a line break between the picture's own lines. So they reach the devices of whoever sees the picture, which find them without a connection too, and they're in the household's copies. Only the household sets them. The picture's caption is never touched.
  - **For search, they're pieces of their own,** at the picture's line. A result found by them shows the picture with the words that match.
  - **A picture that can't be read** is left without words, as one that has none, and isn't asked about again.
- **Only what has settled is indexed:** a document whose words haven't changed for an hour, or a day after its first change if it never rests, and a picture once, an hour after it's added. Only pieces whose words changed are sent.
- **Each search asks twice.** What was typed is compared with every piece the person can see, after taking away 0.8 times what everyday searches have in common. Then a second model picks from the 12 closest things, up to 6 of them by their words. It's sent what was typed, and each one's title, up to 4 lines, and for up to 3 pictures what each shows and up to 150 letters of what it says.
- **The order:** names that say the words, what the model picked, documents that say the words, then whatever is close enough. Done things come after, and archived ones last. The rule is `bestFirst` in the shared package, for every caller.
- **The models are Google's EmbeddingGemma 2 and Gemma 4 26B, on Cloudflare's Workers AI.** Numbers from two models are never compared: a new model has everything indexed again.
- **Without the models,** search goes on. A search waits for them for 1.4 seconds at most, which leaves the answer time to reach the app before its list settles, then leaves out the picks, or everything by meaning when the first model hasn't answered. Indexing tries again after 15 minutes, or an hour once the free units are used up.
- **The free 10,000 units cover the last 24 hours at any moment,** for the whole account. Settings shows how much of them is used (`how-does-foyer-show-its-use-of-the-free-plan.md`). The household counts its own, and stops indexing at 8,000 to leave some for searches. A search takes about 6, describing a picture 3.3, and reading its words 3 to 5, or about 25 for a page full of them.
- **Stored in the household's own database:** `search_pieces`, with the numbers and descriptions, `search_waiting`, with what waits to settle, and `search_units`. Unlike the words in pictures, they never reach devices, are left out of the copies, and are made again after a restore from one. What's erased is erased from them too. Neither what was typed nor what was picked is kept.
- **How good it is, is measured** on a made-up household, with the models' real answers recorded (`packages/search-benchmark/README.md`). Finding what's wanted counts five times as much as showing nothing when it isn't there. Search scores 83 of 100, and finds 57 of 62 things in the first five. By words alone it scored 33, and found 13.

**Why:**
- People rarely remember the words they wrote, and pictures have none that anyone typed. By words alone, search found a fifth of what people looked for (#1170).
- A receipt, a label or a letter is often remembered by a word on it, which one sentence about the picture leaves out (#1057).
- The owner values finding the thing far more than staying quiet when it isn't there: a stray result costs a glance, while a missed one means the search failed (#1055).
- Closeness alone can't tell what's near from what's right. Picking found 57 where cutoffs found 43 (#1055).
- Everyday searches are close to one another, and some pieces are close to anything typed. Taking away what they share fixes that, and stores nothing more.
- People look for old documents more than for what they've just written, which the words find at once. Waiting for them to settle sends a document once rather than at every pause.
- Workers AI is free at this size and on the account Foyer already runs on. Cloudflare doesn't keep what it's sent, or train on it.
- Comparing every piece at each search is quick enough for one household, and needs no second store to keep in step.

**Rejected:**
- Gemini Embedding 2: a second company, and it needs billing for Google not to use what it's sent.
- Cutoffs alone, without the second model: quieter, but they find a quarter less.
- 256 numbers for each piece: a third of the room, but they find 37 of 62 rather than 43.
- Keeping the words in pictures from the second model: search scores 80 rather than 83 without them, since they say what a paper is about (#1057).
- Putting the words read in a picture's caption: the caption is what someone wrote about it.
- Indexing at each change, or once a night: the first sends the same words over and over, and there's room for more often than the second.
- Vectorize, Cloudflare's store for such numbers: a second store to keep in step with who sees what, with deletes and with restores. It's the way out if the household ever outgrows comparing by itself.
