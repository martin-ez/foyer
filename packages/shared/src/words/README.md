# The words of Hand-me-downs

The words its puzzles are made of and played with, in English (`en.ts`) and in Spanish (`es.ts`), from 3 to 7 letters long. Spanish ones have no accents, as in crosswords, and ñ is a letter of its own.

| List | What it's for |
| --- | --- |
| `common` | Puzzles are made of these |
| `fairlyCommon` | With the common ones, a puzzle has only one answer |
| `rare` | They count when someone plays one |

**They decide the puzzles,** so a word added, taken out or moved changes those of days to come. Change them only from a day at least two weeks after the release, and keep the old lists for the days before ([why](../../../../decisions/how-does-the-daily-puzzle-work.md)).

**They're only loaded to make a puzzle.** Import them with `import()`, never from what opening the app needs.

## Where they come from

They're the words of two dictionaries, sorted by how often `wordfreq` finds them. Common ones come up at least 10 times in a million words, fairly common ones at least once, and rare ones once in ten million. Slurs and explicit words, such as those of `naughty-words`, are in no list. Names, and rude, grim or odd words, aren't among the common ones, so they're never in a puzzle.

## Licence

These lists are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as the counts they're sorted by are, rather than Foyer's MIT licence. They're made from:

- **[wordfreq](https://github.com/rspeer/wordfreq)** by Robyn Speer, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Its counts come from [Google Books Ngrams](http://books.google.com/ngrams), the [Leeds Internet Corpus](http://corpus.leeds.ac.uk/list.html), [Wikipedia](https://www.wikipedia.org), [ParaCrawl](https://paracrawl.eu), [OpenSubtitles](http://www.opensubtitles.org/) through [OPUS](http://opus.nlpl.eu/OpenSubtitles.php), Twitter, and [SUBTLEX](http://crr.ugent.be/programs-data/subtitle-frequencies), which Marc Brysbaert and others made and give away freely.
- **[an-array-of-english-words](https://github.com/words/an-array-of-english-words)**, © 2014 Zeke Sikelianos, and **[an-array-of-spanish-words](https://github.com/words/an-array-of-spanish-words)**, © 2016 Zeke Sikelianos, both under the [MIT licence](https://opensource.org/license/mit).
- **[naughty-words](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words)** by Shutterstock and others, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), only to know what to leave out.
