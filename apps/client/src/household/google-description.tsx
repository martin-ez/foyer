import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { descriptionOver } from "./from-google";
import { useView } from "./household-context";

/** What Google Calendar says of an item, only to read, over what people write on its page. */
export function GoogleDescription({ itemId }: { itemId: string }) {
  const description = useView((view) => descriptionOver(view, itemId));
  const styles = useStyles();
  return description === "" ? null : (
    <View role="note" style={styles.description}>
      <Words kind="detail">From Google, only to read</Words>
      <Words kind="text" tone="label" selectable>
        {description}
      </Words>
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  description: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
}));
