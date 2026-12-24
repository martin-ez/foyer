# Search benchmark

A made-up household, searches for it, and what each search should find. It measures a way of searching the same way every time, so that a change to the search is compared with what came before rather than judged by a few tries.

The family is invented. Nothing from anyone's real household is in it, and nothing may be added from one.

## What's in it

- **`data/items.json`:** what a family of four in Cork keeps in Foyer: mostly short titles, as people write them, with some lists and a few long pages, in English and Spanish. A line that starts with `# ` is a heading.
- **`data/pictures.json`:** the pictures on those pages, whose files are in `data/pictures/`. `shows` and `words` say what's in each one, for whoever judges the answers. A search must work that out from the picture, so never give it either. A photo with a `source` is from Wikimedia Commons, under the licence it names. The others were made for this: photos with an image model, and documents and drawings with code.
- **`data/thumbnails/`:** the same pictures, small, as the app keeps them beside each one.
- **`data/searches.json`:** what each person typed, the moment they typed it and what they hoped to see, then what's right to show: `wanted` is what they were after, any of which will do, and `related` is worth showing too. Anything else is a stray. When nothing is wanted, a good search shows nothing stray.

The searches are in two halves with the same mix of kinds. **Choose settings, such as how close is close enough, only on the `choosing` half, and report how good the search is only from the `reporting` half.** Settings chosen on the searches they're reported on look better than they are.

## Measuring a search

`outcomesOf` asks a search everything in one half, and `reportOf` writes how it went. A search is any function that takes what was typed and gives the ids of the items it shows, best first, with a picture shown as the item it's on.

The report starts with a score out of 100, from `scoreOf`. **Choose between ways of searching by the score.** It counts finding what's wanted in the first five results five times as much as showing nothing stray when there's nothing to find, because Foyer's owner values finding far more: a stray result costs a glance, while a missed one means the search failed.

Both of Foyer's searches are measured by its tests, which fail when one finds more or less than what's kept in the `search-benchmark` folder beside them:

- **By words,** in the app: `apps/client/test/documents/search-benchmark.test.ts`.
- **By meaning and words,** in the backend: `apps/server/test/documents/search-benchmark.test.ts`. It runs the household's own code, and the models' answers come from a recording, `apps/server/test/recorded-answers.jsonl`, so it needs no network and gives the same figures each time.

```bash
pnpm --filter @foyer/client exec vitest run test/documents/search-benchmark.test.ts
```

```bash
pnpm --filter @foyer/server exec vitest run test/documents/search-benchmark.test.ts
```

When a change to a search is meant to change the figures, add `-u` to keep the new ones, and the pull request shows what got better and what got worse.

When it changes what the models are asked, such as how a page is cut into pieces or the wording of a question, the backend's test says that they were never asked this. Then record their answers:

```bash
CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… pnpm --filter @foyer/server record-search
```

It asks the real models only for what isn't recorded, drops what's no longer asked, and keeps the new figures. The token has to be one that can run Workers AI. Each search asked again takes about 5 of the account's 10,000 free units over 24 hours, which the household's own search uses too, and each picture 3.3. Meaning costs next to nothing.

With 62 searches wanting something in each half, a difference of three or four between two ways of searching can be chance. Look at which searches changed, not only at how many.

## How it was made

1. A description of the family was written: who they are, and what was going on in their year.
2. Two writers, one for each parent, wrote the pages from it, and said what each picture shows.
3. Three searchers typed the searches from the description alone, without seeing any page, so the searches don't borrow the pages' words. Many are for things the household never wrote down, as happens in life.
4. Two judges, apart from each other, compared every search with every page. They agreed on what was wanted for 167 of the 168.
5. Other models looked for answers the judges had missed, and every page that holds the words typed was checked too. What was left was settled by one rule: `related` is what the person would be glad to see, or would understand seeing, for those words.

The writers, the searchers and the judges were all AI models, so they can share blind spots. Agreement between them says the answers are consistent, not that people would type these searches. For that, Foyer's owner read 20 of them, drawn at random, and said they look real.

## Changing it

- **Correct a wrong answer** when you find one, in a change of its own, and keep the figures from after it.
- **Never drop or reword a search because it's hard,** or because a search you're working on gets it wrong.
- **Add searches** when people search in a way none of these do. Write what they'd type before looking at the pages, judge it against all of them, and add as many to each half.
