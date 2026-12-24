import { foldWords } from "@foyer/shared/documents";
import { type ItemIcon, itemIcons } from "./item-icons";

const suggestedAtMost = 5;
const fromFirstWord = 3;
const wordsApart = 3;

const small = new Set(
  "a an all and at by for from in is it my new next of on our out the this to up with".split(" "),
);
const asking = new Set(
  "ask book bring buy call check choose clear find get make measure order pay post print put return sell take wrap".split(
    " ",
  ),
);

type Known = {
  icon: ItemIcon;
  name: string[];
  all: string[];
  isCalled: string[];
  means: Set<string>;
};

let known: Known[] | null = null;

/** The icons someone looks for with `typed`: those that have a word starting with each word of it,
 *  or its singular, those whose own name does first. */
export function iconsFor(typed: string): ItemIcon[] {
  const asked = lettersOf(typed);
  if (asked.length === 0) return [];
  const has = (words: string[], sought: string) =>
    words.some((word) => word.startsWith(sought) || word === singular(sought));
  const found = everyIcon().filter(({ all }) => asked.every((each) => has(all, each)));
  const named = found.filter(({ name }) => asked.every((each) => has(name, each)));
  return iconsOf([...named, ...found]);
}

/** Up to five icons that suit something called `title`, the likeliest first. They go by the first
 *  word of it that an icon knows, and one close behind, since a title can be a long sentence. A word
 *  that asks for something, as in "Book the flights", counts only when no other does. */
export function suggestedIcons(title: string): ItemIcon[] {
  const words = lettersOf(title);
  const said = new Set(words.map(singular));
  const knownIn = words
    .map((word, at) => ({
      word,
      at,
      icons: small.has(word) ? [] : iconsSuiting(singular(word), said),
    }))
    .filter(({ icons }) => icons.length > 0);
  const things = knownIn.filter(({ word }) => !asking.has(word));
  const [first, ...rest] = things.length > 0 ? things : knownIn;
  if (!first) return [];
  const next = rest.find(({ word }) => singular(word) !== singular(first.word));
  const isClose = next !== undefined && next.at - first.at <= wordsApart;
  const second = isClose ? next.icons : [];
  const both = first.icons.filter((each) => second.includes(each));
  const inOrder = [...both, ...first.icons.slice(0, fromFirstWord), ...second, ...first.icons];
  return iconsOf(inOrder).slice(0, suggestedAtMost);
}

function iconsSuiting(word: string, said: Set<string>): Known[] {
  const every = everyIcon();
  const called = every.filter(
    ({ isCalled }) => isCalled.includes(word) && isCalled.every((each) => said.has(each)),
  );
  return [...called, ...every.filter(({ means }) => means.has(word))];
}

function everyIcon(): Known[] {
  known ??= (Object.keys(itemIcons) as ItemIcon[]).map((icon) => {
    const { says, words } = itemIcons[icon];
    const name = lettersOf(says);
    const others = lettersOf(words);
    return {
      icon,
      name,
      all: [...name, ...others],
      isCalled: name.map(singular),
      means: new Set(others.map(singular)),
    };
  });
  return known;
}

function iconsOf(found: Known[]): ItemIcon[] {
  return [...new Set(found.map(({ icon }) => icon))];
}

function lettersOf(words: string): string[] {
  return (
    foldWords(words)
      .replace(/['’]s(?!\p{L})/gu, "")
      .match(/\p{L}+/gu) ?? []
  );
}

function singular(word: string): string {
  if (word.length < 4) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  return /[^s]s$/.test(word) ? word.slice(0, -1) : word;
}
