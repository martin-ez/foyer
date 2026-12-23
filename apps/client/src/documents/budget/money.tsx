import { stylesFrom } from "../design/design";
import type { TextKind } from "../design/tokens";
import { type Tone, Words } from "../design/words";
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
}: {
  two: Two;
  kind: TextKind;
  strong?: TextKind;
  tone?: Tone | undefined;
  after?: string;
}) {
  const styles = useStyles();
  const own = was === null ? tone : "pencil";
  return (
    <Words kind={kind} {...(tone && was === null ? { tone } : {})} style={styles.money}>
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

const useStyles = stylesFrom(({ colours }) => ({
  money: { fontVariant: ["lining-nums", "tabular-nums"], whiteSpace: "nowrap" } as object,
  was: {
    color: colours.crossedOut,
    textDecorationLine: "line-through",
    textDecorationColor: colours.pencil,
  },
}));
