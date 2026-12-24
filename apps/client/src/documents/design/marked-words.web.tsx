import { useDesign } from "./design";

/** Words with a stretch of them, `from` one letter `to` another, marked as what someone searched
 *  for. */
export function MarkedWords({
  words,
  marked,
}: {
  words: string;
  marked: { from: number; to: number } | undefined;
}) {
  const { colours, grow } = useDesign();
  if (!marked) return words;
  const { from, to } = marked;
  return (
    <>
      {words.slice(0, from)}
      <mark style={{ backgroundColor: colours.match, color: "inherit", borderRadius: grow(3) }}>
        {words.slice(from, to)}
      </mark>
      {words.slice(to)}
    </>
  );
}
