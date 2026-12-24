import type { StyleProp, TextStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { Dotted } from "../design/dotted";
import type { TextKind } from "../design/tokens";
import { type Tone, Words } from "../design/words";
import type { SumFacts } from "./budget-now";
import type { Two } from "./budget-words";

/** An amount in words, in the letters of `kind`, or of `strong` when it stands out from the words
 *  around it. When a draft makes it another, the plan's is crossed out before it, and it's in blue.
 *  `after` goes on after it. */
export function Money({
  two: { now, was },
  kind,
  strong = kind,
  tone,
  after = "",
  style,
}: {
  two: Two;
  kind: TextKind;
  strong?: TextKind;
  tone?: Tone | undefined;
  after?: string;
  style?: StyleProp<TextStyle>;
}) {
  const styles = useStyles();
  const own = was === null ? tone : "pencil";
  return (
    <Words kind={kind} {...(tone && was === null ? { tone } : {})} style={[styles.money, style]}>
      {was === null ? null : (
        <>
          <Words kind={kind} style={styles.was}>
            {was}
          </Words>{" "}
        </>
      )}
      <Words kind={strong} {...(own ? { tone: own } : {})}>
        {now}
      </Words>
      {after}
    </Words>
  );
}

/** What a kind comes to in a month, with `after` going on after it, and its share of what goes out
 *  when it has one. */
export function MoneyAndShare({
  sum,
  kind,
  after,
}: {
  sum: SumFacts;
  kind: "besideHeading" | "underTitle";
  after: string;
}) {
  const styles = useStyles();
  return (
    <Dotted kind={kind} style={styles.money}>
      <Money two={sum} kind={kind} after={after} />
      {sum.share}
    </Dotted>
  );
}

const useStyles = stylesFrom(({ colours }) => ({
  money: { fontVariant: ["lining-nums", "tabular-nums"] },
  was: {
    color: colours.crossedOut,
    textDecorationLine: "line-through",
    textDecorationColor: colours.pencil,
  },
}));
