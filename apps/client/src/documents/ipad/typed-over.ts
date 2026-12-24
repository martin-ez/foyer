type Words = { words: string; from: number; to: number };

/** What someone typed, over the words as the app has them by now: they type on while it changes what
 *  they typed before, as when a dash becomes a bullet. What they did to `before` is done where the
 *  caret is `now`. */
export function typedOver(
  now: Words,
  before: string,
  typed: { words: string; caret: number },
): { words: string; caret: number } {
  if (now.words === before) return typed;
  const { words, caret } = typed;
  let start = 0;
  while (start < caret && start < before.length && words[start] === before[start]) start += 1;
  const after = Math.min(words.length - caret, before.length - start);
  const removed = now.from === now.to ? before.length - after - start : 0;
  const from = Math.max(0, now.from - removed);
  const written = words.slice(start, words.length - after);
  return {
    words: now.words.slice(0, from) + written + now.words.slice(now.to),
    caret: from + written.length,
  };
}
