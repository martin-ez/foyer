import { type ReactNode, useRef, useState } from "react";
import { type HostInstance, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { useFocusWhile } from "../design/focus";
import { useHeightOverKeyboard } from "../design/keyboard";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { useColumn } from "../frame/column";
import { messages } from "../frame/messages";
import { openThings } from "../frame/open-things";
import { PageCard } from "../frame/page-card";

/** The three dots at the end of a page's bar, and the card they open, with what's rarely done to
 *  the page. `children` gives what's in the card, from what closes it. */
export function PageMenu({
  says,
  label,
  children,
}: {
  says: string;
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const column = useColumn();
  const window = useWindowDimensions();
  const overKeyboard = useHeightOverKeyboard();
  const { beside, edges, sizes } = useDesign();
  const styles = useStyles();
  const room = column
    ? Math.min(column.height, overKeyboard - beside.top)
    : Math.min(window.height, overKeyboard);
  const tallest = room - edges.top - sizes.bar - edges.bottom;
  const close = () => setOpen(false);
  const open = () => {
    openThings.closeAll();
    messages.drop();
    setOpen(true);
  };
  return (
    <>
      <PictureButton label={says} aria-expanded={isOpen} onPress={isOpen ? close : open}>
        <Picture icon="more" size={22} line="dots" />
      </PictureButton>
      {isOpen ? (
        <PageCard role="group" label={label} style={styles.card} onClose={close}>
          <View style={{ maxHeight: tallest }}>{children(close)}</View>
        </PageCard>
      ) : null}
    </>
  );
}

/** Things in a page's menu one under another, which scroll when they don't fit. */
export function MenuList({
  isHidden = false,
  children,
}: {
  isHidden?: boolean;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <ScrollView
      style={[styles.list, isHidden && styles.hidden]}
      contentContainerStyle={styles.inList}
    >
      {children}
    </ScrollView>
  );
}

/** Something a page's menu does, or shows when it `opens`: its mark, what it's called, and what it
 *  is now. */
export function MenuChoice({
  mark,
  title,
  value,
  opens = false,
  onPress,
}: {
  mark: ReactNode;
  title: string;
  value?: string;
  opens?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={value ? `${title}: ${value}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
    >
      <View style={styles.mark}>{mark}</View>
      <View style={styles.says}>
        <Words kind="item">{title}</Words>
        {value === undefined ? null : (
          <Words kind="field" numberOfLines={1} style={styles.value}>
            {value}
          </Words>
        )}
      </View>
      {opens ? <Picture icon="next" size={18} line="strong" tone="label" /> : null}
    </Pressable>
  );
}

/** What a page's menu shows in place of what it showed before, such as the colours of a space, with
 *  its `title` and the way back, which stay as the rest scrolls. It takes the focus, and gives it
 *  back once it goes. */
export function MenuPart({
  title,
  isHidden = false,
  onBack,
  children,
}: {
  title: string;
  isHidden?: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  const part = useRef<HostInstance>(null);
  const styles = useStyles();
  useFocusWhile(part);
  return (
    <View
      ref={part}
      role="group"
      aria-label={title}
      tabIndex={-1}
      style={[styles.part, isHidden && styles.hidden]}
    >
      <Pressable
        role="button"
        aria-label="Back"
        onPress={onBack}
        style={({ pressed }) => [styles.choice, styles.back, pressed && styles.pressed]}
      >
        <View style={styles.mark}>
          <Picture icon="back" size={20} line="strong" />
        </View>
        <View style={styles.says}>
          <Words kind="cardTitle">{title}</Words>
        </View>
      </Pressable>
      {children}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, radii, spacing }) => ({
  card: {
    right: spacing.beside,
    width: grow(300),
    maxWidth: "94%",
    borderRadius: radii.listCard,
  },
  list: { flexGrow: 0, flexShrink: 1 },
  inList: { padding: spacing.close },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    minHeight: grow(46),
    paddingVertical: spacing.close,
    paddingHorizontal: spacing.mark,
    borderRadius: radii.row,
  },
  pressed: { opacity: 0.6 },
  mark: { width: grow(22), alignItems: "center" },
  says: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.mark,
  },
  value: { flexGrow: 1, flexShrink: 1, flexBasis: grow(60), minWidth: 0, textAlign: "right" },
  part: { flexShrink: 1, minHeight: 0, outlineWidth: 0 },
  back: { marginTop: spacing.close, marginHorizontal: spacing.close },
  hidden: { display: "none" },
}));
