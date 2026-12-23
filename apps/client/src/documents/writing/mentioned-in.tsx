import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { useView } from "../household/household-context";
import { LinkedItem } from "./linked-item";
import type { Paper } from "./paper";

/** The documents that link to a page's own item, at the end of it, when there are any. */
export function MentionedIn({ paper }: { paper: Paper }) {
  const styles = useStyles();
  const mentions = useView((view) =>
    view.mentionsOf(paper.id).filter((id) => view.wayTo(id) !== null),
  );
  if (mentions.length === 0) return null;
  return (
    <View role="group" aria-label="Mentioned in" style={styles.mentions}>
      <Words kind="detail" style={styles.title}>
        Mentioned in
      </Words>
      {mentions.map((id) => (
        <LinkedItem key={id} id={id} since={paper.since} />
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  mentions: { paddingTop: spacing.heading, userSelect: "none" } as object,
  title: { paddingHorizontal: spacing.page, paddingBottom: spacing.close },
}));
