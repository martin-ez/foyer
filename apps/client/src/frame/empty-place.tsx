import { stylesFrom } from "../design/design";
import { Words } from "../design/words";

const goesHere = {
  today: "Nothing for today. What you add here waits in your Inbox, dated today.",
  inbox: "All sorted. Whatever you add without a space lands here.",
  budget: "No plan yet. What comes in and what goes out each month goes here.",
  habits: "Add something you’d like to do often.",
};

/** What a place says while there's nothing in it: one line about what goes there. */
export function EmptyPlace({ place }: { place: keyof typeof goesHere }) {
  const styles = useStyles();
  return (
    <Words kind="text" tone="label" style={styles.words}>
      {goesHere[place]}
    </Words>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingVertical: spacing.close, paddingHorizontal: spacing.page },
}));
