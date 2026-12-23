import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "../../design/button";
import { stylesFrom } from "../../design/design";
import type { Icon } from "../../design/icons";
import { Picture } from "../../design/picture";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useHousehold, useView } from "../../household/household-context";
import { spaceName } from "../../household/item-facts";
import { joinedNames } from "../../household/people";
import { holdsOf } from "../../sync/rows";
import { useEditor } from "../editor-context";

/** Who sees a space: only the person whose it is, or everyone. Before a space that holds something is
 *  shared, it says who will see it and asks, since that can't be undone. */
export function WhoPanel({ spaceId }: { spaceId: string }) {
  const editor = useEditor();
  const household = useHousehold();
  const styles = useStyles();
  const [isAsking, setIsAsking] = useState(false);
  const { shared, holds, isMine, owner, others, name, hasDrawings } = useView((view) => {
    const { space } = view.item(spaceId) ?? {};
    const { rows, ink } = holdsOf(view.rows, spaceId);
    return {
      shared: space?.shared ?? false,
      holds: rows || ink,
      isMine: space?.ownerId === household.memberId,
      owner: household.nameOf(space?.ownerId ?? ""),
      others: household.others,
      name: spaceName(view, spaceId),
      hasDrawings: [...view.rows.drawing.values()].some((each) => each.spaceId === spaceId),
    };
  });
  const share = () => {
    setIsAsking(false);
    editor.setSpaceShared(spaceId, true);
  };
  if (isAsking && !shared) {
    return (
      <Asking
        title={`${joinedNames(others) || "Everyone"} will see everything in “${name}”`}
        words="After that, it can’t be made private again."
        more={hasDrawings ? "That includes its old drawings, which don’t show here." : null}
        onStay={() => setIsAsking(false)}
        onShare={share}
      />
    );
  }
  const staysShared = shared && (holds || !isMine);
  return (
    <View style={styles.panel}>
      <View role="radiogroup" aria-label="Who sees it" style={styles.choices}>
        <Choice
          name="Only you"
          words="Nobody else sees it"
          icon="onlyYou"
          isChosen={!shared}
          can={!staysShared}
          onPress={() => shared && editor.setSpaceShared(spaceId, false)}
        />
        <Choice
          name="Everyone"
          words={joinedNames(["You", ...others])}
          icon="everyone"
          isChosen={shared}
          onPress={() => {
            if (shared) return;
            if (holds) setIsAsking(true);
            else share();
          }}
        />
      </View>
      {staysShared ? (
        <Words kind="part" tone="strong" style={styles.stays}>
          {holds
            ? "Once shared, a space stays shared."
            : `Only ${owner} can make it private again.`}
        </Words>
      ) : null}
    </View>
  );
}

function Choice({
  name,
  words,
  icon,
  isChosen,
  can = true,
  onPress,
}: {
  name: string;
  words: string;
  icon: Icon;
  isChosen: boolean;
  can?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const tone = isChosen ? "onInk" : "ink";
  return (
    <Pressable
      role="radio"
      aria-checked={isChosen}
      aria-disabled={!can}
      disabled={!can}
      {...keepsCaret}
      onPress={onPress}
      style={[styles.choice, isChosen && styles.chosen, !can && styles.pale]}
    >
      <View style={styles.title}>
        <Picture icon={icon} size={20} line="icon" tone={tone} />
        <Words kind="explained" tone={tone} numberOfLines={1}>
          {name}
        </Words>
      </View>
      <Words kind="explanation" tone={isChosen ? "onInk" : "strong"} numberOfLines={1}>
        {words}
      </Words>
    </Pressable>
  );
}

function Asking({
  title,
  words,
  more,
  onStay,
  onShare,
}: {
  title: string;
  words: string;
  more: string | null;
  onStay: () => void;
  onShare: () => void;
}): ReactNode {
  const styles = useStyles();
  return (
    <View role="alertdialog" aria-label={title} style={styles.asking}>
      <Words kind="asked">{title}</Words>
      <View>
        <Words kind="happens">{words}</Words>
        {more ? <Words kind="happens">{more}</Words> : null}
      </View>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Keep it private" large onPress={onStay} />
        </View>
        <View style={styles.button}>
          <Button title="Share it" main large onPress={onShare} />
        </View>
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, sizes, spacing }) => ({
  panel: { gap: spacing.mark, paddingTop: spacing.heading, paddingHorizontal: spacing.mark },
  choices: { flexDirection: "row", gap: grow(8) },
  choice: {
    flex: 1,
    minWidth: 0,
    minHeight: sizes.explained,
    justifyContent: "center",
    paddingHorizontal: spacing.edge,
    borderRadius: radii.choice,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
  pale: { opacity: 0.45 },
  title: { flexDirection: "row", alignItems: "center", gap: grow(8) },
  stays: { paddingHorizontal: spacing.close },
  asking: { gap: spacing.close, paddingTop: spacing.dialog, paddingHorizontal: spacing.heading },
  buttons: { flexDirection: "row", gap: grow(8), paddingTop: spacing.mark },
  button: { flex: 1, minWidth: 0 },
}));
