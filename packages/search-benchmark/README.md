# Search benchmark

A made-up household, searches for it, and what each search should find, so that a change to search is measured against what came before rather than judged by a few tries. Nothing in it is from a real household, and nothing may be added from one.

## What's in it

- **`data/items.json`:** what a family of four in Cork keeps in Foyer, in English and Spanish.
- **`data/pictures.json`:** the pictures on those pages, whose files are in `data/pictures/` and `data/thumbnails/`. `shows` and `words` are for whoever judges the answers: never give them to a search, which has to work them out from the picture. A photo with a `source` is from Wikimedia Commons, under the licence it names, and the others were made for this.
- **`data/searches.json`:** what each person typed, and what's right to show. Any of `wanted` is what they were after, `related` is worth showing too, and anything else is a stray.

The searches are in two halves with the same mix of kinds. **Choose settings, such as how close is close enough, only on the `choosing` half, and report how good the search is only from the `reporting` half.** Settings chosen on the searches they're reported on look better than they are.

## Measuring a search

`outcomesOf` asks a search everything in one half, and `reportOf` writes how it went, starting with a score out of 100. **Choose between ways of searching by the score.** It counts finding what's wanted in the first five results five times as much as showing nothing stray when there's nothing to find: a stray costs a glance, while a miss means the search failed.

Both of Foyer's searches are measured by its tests, which fail when one finds more or less than what's kept in the `search-benchmark` folder beside them:

- **By words,** in the app: `apps/client/test/search-benchmark.test.ts`.
- **By meaning and words,** in the backend: `apps/server/test/search-benchmark.test.ts`. It runs the household's own code, and the models' answers come from a recording, `apps/server/test/recorded-answers.jsonl`, so it needs no network and gives the same figures each time.

```bash
pnpm --filter @foyer/client exec vitest run test/search-benchmark.test.ts
```

```bash
pnpm --filter @foyer/server exec vitest run test/search-benchmark.test.ts
```

When a change to a search is meant to change the figures, add `-u` to keep the new ones, and the pull request shows what got better and what got worse.

When it changes what the models are asked, such as how a page is cut into pieces or the wording of a question, the backend's test says that they were never asked this. Then record their answers:

```bash
CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… pnpm --filter @foyer/server record-search
```

It asks the real models only for what isn't recorded, drops what's no longer asked, and keeps the new figures. The token has to be one that can run Workers AI. Each search asked again takes about 6 of the account's 10,000 free units over 24 hours, which the household's own search uses too, and each picture 3.3 to describe and about 4 to read. Meaning costs next to nothing.

With 62 searches wanting something in each half, a difference of three or four between two ways of searching can be chance. Look at which searches changed, not only at how many.

## How it was made

AI models made it, each apart from the others, so that the searches don't borrow the pages' words: two wrote the pages from a description of the family, three typed searches from the description alone, and two judged every search against every page, agreeing on what was wanted for 167 of the 168. Many searches are for things the household never wrote down, as happens in life.

Models can share blind spots, so this says that the answers are consistent, not that people would type these searches. A person also read 20 of them, drawn at random, and found them realistic.

## Changing it

- **Correct a wrong answer** when you find one, in a change of its own, and keep the figures from after it.
- **Never drop or reword a search because it's hard,** or because a search you're working on gets it wrong.
- **Add searches** when people search in a way none of these do. Write what they'd type before looking at the pages, judge it against all of them, and add as many to each half.
