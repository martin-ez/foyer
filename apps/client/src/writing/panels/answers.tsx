import { type RefObject, useEffect, useRef } from "react";
import { type HostInstance, Pressable, type Role, StyleSheet } from "react-native";
import { Card } from "../../design/card";
import { Choice } from "../../design/choices";
import { stylesFrom } from "../../design/design";
import { useFocusWhile } from "../../design/focus";
import { useOneStop } from "../../design/one-stop";
import { Picture } from "../../design/picture";
import { clipped, keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useOpenThing } from "../../frame/open-things";

/** One of the answers a part of a panel can have. */
export type Answer = { says: string; isSo: boolean; pick: () => void };

/** What closes the list that's over a panel, for a tap where the panel has nothing. */
export type ClosesList = RefObject<(() => void) | null>;

/** A short list over a panel of the answers one of its parts can have, with a tick on the one it
 *  has. A tap picks one and closes it, and a tap anywhere else in the panel only closes it. */
export function Answers({
  name,
  answers,
  closesList,
  onClose,
}: {
  name: string;
  answers: readonly Answer[];
  closesList: ClosesList;
  onClose: () => void;
}) {
  const styles = useStyles();
  const list = useRef<HostInstance>(null);
  useFocusWhile(list);
  useOneStop(list);
  useOpenThing("panel", true, onClose);
  useEffect(() => {
    closesList.current = onClose;
    return () => {
      closesList.current = null;
    };
  }, [closesList, onClose]);
  return (
    <>
      <Pressable
        role="button"
        aria-label="Close the choices"
        {...keepsCaret}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <Card
        ref={list}
        role={"listbox" as Role}
        aria-label={name}
        tabIndex={-1}
        style={[styles.list, clipped]}
      >
        {answers.map(({ says, isSo, pick }) => {
          const choose = () => {
            onClose();
            if (!isSo) pick();
          };
          return (
            <Choice
              key={says}
              {...keepsCaret}
              role="option"
              isPicked={isSo}
              onPick={choose}
              style={styles.answer}
            >
              <Words kind="smallChoice" style={styles.says}>
                {says}
              </Words>
              {isSo ? <Picture icon="chosen" size={20} line="leading" /> : null}
            </Choice>
          );
        })}
      </Card>
    </>
  );
}

const useStyles = stylesFrom(({ grow, radii, spacing }) => ({
  list: {
    position: "absolute",
    right: spacing.mark + grow(6),
    bottom: spacing.beside + grow(4),
    minWidth: grow(190),
    maxWidth: "100%",
    padding: grow(5),
    borderRadius: radii.list,
    outlineWidth: 0,
  },
  answer: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(14),
    minHeight: grow(42),
    paddingHorizontal: spacing.mark,
    borderRadius: radii.row,
  },
  says: { flex: 1 },
}));
