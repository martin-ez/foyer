import { Text } from "react-native";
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
  const { colours } = useDesign();
  if (!marked) return words;
  const { from, to } = marked;
  return (
    <>
      {words.slice(0, from)}
      <Text style={{ backgroundColor: colours.match }}>{words.slice(from, to)}</Text>
      {words.slice(to)}
    </>
  );
}
