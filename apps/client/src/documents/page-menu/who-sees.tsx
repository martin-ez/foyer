import { useRef, useState } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { useFocusWhile } from "../design/focus";
import type { Icon } from "../design/icons";
import { Picture } from "../design/picture";
import { turnsWithSpace } from "../design/views";
import { Words } from "../design/words";
import { useHousehold, useView } from "../household/household-context";
import { spaceName } from "../household/item-facts";
import { joinedNames } from "../household/people";
import { holdsOf } from "../sync/rows";
import { useEditor } from "../writing/editor-context";
import { MenuList, MenuPart } from "./page-menu";

/** Who sees a space: only the person whose it is, or everyone. Before a space that holds something is
 *  shared, it says who will see it and asks, since that can't be undone. */
export function WhoSees({ spaceId, onBack }: { spaceId: string; onBack: () => void }) {
  const editor = useEditor();
  const household = useHousehold();
  const styles = useStyles();
  const [asks, setAsks] = useState(false);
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
  const isAsking = asks && !shared;
  const staysShared = shared && (holds || !isMine);
  const share = () => {
    setAsks(false);
    editor.setSpaceShared(spaceId, true);
  };
  return (
    <>
      <MenuPart title="Who sees it" isHidden={isAsking} onBack={onBack}>
        <MenuList>
          <View role="radiogroup" aria-label="Who sees it">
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
                if (holds) setAsks(true);
                else share();
              }}
            />
          </View>
          {staysShared ? (
            <Words kind="explanation" style={styles.stays}>
              {holds
                ? "Once shared, a space stays shared."
                : `Only ${owner} can make it private again.`}
            </Words>
          ) : null}
        </MenuList>
      </MenuPart>
      {isAsking ? (
        <MenuList>
          <Asking
            title={`${joinedNames(others) || "Everyone"} will see everything in “${name}”`}
            words="After that, it can’t be made private again."
            more={hasDrawings ? "That includes its old drawings, which don’t show here." : null}
            onStay={() => setAsks(false)}
            onShare={share}
          />
        </MenuList>
      ) : null}
    </>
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
  return (
    <Pressable
      role="radio"
      aria-checked={isChosen}
      aria-disabled={!can}
      disabled={!can}
      onPress={onPress}
      {...turnsWithSpace(() => can && onPress())}
      style={styles.choice}
    >
      <View style={styles.mark}>
        <Picture icon={icon} size={20} line="strong" />
      </View>
      <View style={styles.words}>
        <Words kind="explained">{name}</Words>
        <Words kind="explanation">{words}</Words>
      </View>
      {isChosen ? <Picture icon="chosen" size={20} line="strong" /> : null}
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
}) {
  const asking = useRef<HostInstance>(null);
  const styles = useStyles();
  useFocusWhile(asking);
  return (
    <View ref={asking} role="alertdialog" aria-label={title} tabIndex={-1} style={styles.asking}>
      <Words kind="asked">{title}</Words>
      <View>
        <Words kind="happens">{words}</Words>
        {more ? <Words kind="happens">{more}</Words> : null}
      </View>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Keep it private" snug onPress={onStay} />
        </View>
        <View style={styles.button}>
          <Button title="Share it" main snug onPress={onShare} />
        </View>
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, radii, sizes, spacing }) => ({
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    minHeight: sizes.explained,
    paddingVertical: spacing.close,
    paddingHorizontal: spacing.mark,
    borderRadius: radii.row,
  },
  mark: { width: grow(22), alignItems: "center" },
  words: { flex: 1, minWidth: 0 },
  stays: {
    marginTop: spacing.close,
    marginBottom: grow(8),
    marginHorizontal: spacing.mark,
  },
  asking: {
    gap: spacing.close,
    paddingTop: spacing.mark,
    paddingBottom: spacing.beside,
    paddingHorizontal: spacing.mark,
    outlineWidth: 0,
  },
  buttons: { flexDirection: "row", gap: grow(8), paddingTop: grow(8) },
  button: { flex: 1, minWidth: 0 },
}));
