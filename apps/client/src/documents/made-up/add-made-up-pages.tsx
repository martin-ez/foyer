import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { messages } from "../frame/messages";
import { clock } from "../household/clock";
import { useHousehold } from "../household/household-context";
import { madeUpChanges } from "./made-up-changes";

/** Fills the household with made-up pages, to try things with. */
export function AddMadeUpPages() {
  const household = useHousehold();
  const styles = useStyles();
  const add = () => {
    const { inbox, budget } = household.view.get();
    if (!inbox || !household.connection.online.get()) {
      messages.say("You’re offline. Try again once you’re back");
      return;
    }
    const groups = madeUpChanges({ inboxId: inbox.id, budgetId: budget?.id ?? null }, clock.get());
    if (groups.every((changes) => household.make(...changes))) {
      messages.say("The made-up pages are in the menu");
    }
  };
  return (
    <View style={styles.part}>
      <Words kind="text">
        A few spaces to write in and try things with, and a plan for the Budget. Everyone in the
        household gets them, but for the space that’s only yours.
      </Words>
      <Button title="Add made-up pages" onPress={add} />
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  part: { alignItems: "flex-start", gap: spacing.beside, paddingHorizontal: spacing.page },
}));
