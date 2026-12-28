import {
  memo,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ScrollViewInstance, type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "./design";
import { iconsFor, suggestedIcons } from "./finding-icons";
import { type ItemIcon, iconGroups, itemIcons } from "./item-icons";
import { useKeyboardHeight } from "./keyboard";
import { ItemPicture } from "./picture";
import { Radio, RadioGroup } from "./radio";
import { ScrollView } from "./scroll-view";
import { SearchField } from "./search-field";
import { keepsCaret, ringed } from "./views";
import { Words } from "./words";

const drawnAtFirst = 42;
const drawnInFrame = 20;

let iconsBefore = 0;
const groups = Object.entries(iconGroups).map(([title, named]) => {
  const icons = Object.keys(named) as ItemIcon[];
  const before = iconsBefore;
  iconsBefore += icons.length;
  return { title, icons, before };
});
const iconCount = iconsBefore;

/** The icons someone can pick, in groups that scroll under a field that finds them. First come having
 *  none, which `none` draws and `saysNone` calls, and those that suit the `title` of what gets one.
 *  `room` lays out each, `foot` stays clear at the end, and `onSearching` hears the field's focus. */
export function IconChoices({
  title,
  picked,
  none,
  saysNone,
  style,
  room,
  foot,
  onSearching,
  onPick,
}: {
  title: string;
  picked: ItemIcon | null;
  none: ReactNode;
  saysNone: string;
  style: StyleProp<ViewStyle>;
  room: StyleProp<ViewStyle>;
  foot: number;
  onSearching?: (isSearching: boolean) => void;
  onPick: (icon: ItemIcon | null) => void;
}) {
  const styles = useStyles();
  const list = useRef<ScrollViewInstance>(null);
  const hasKeyboard = useKeyboardHeight() > 0;
  const [typed, setTyped] = useState("");
  const asked = useDeferredValue(typed.trim());
  const found = useMemo(() => iconsFor(asked), [asked]);
  const suggested = useMemo(() => suggestedIcons(title), [title]);
  const latest = useRef(onPick);
  latest.current = onPick;
  const pick = useCallback((icon: ItemIcon | null) => latest.current(icon), []);
  const each = { picked, room, onPick: pick };
  const noIcon = (
    <Choice icon={null} label={saysNone} isPicked={picked === null} room={room} onPick={pick}>
      {none}
    </Choice>
  );
  const search = (words: string) => {
    setTyped(words);
    list.current?.scrollTo({ y: 0, animated: false });
  };
  return (
    <View style={[styles.choices, style]}>
      <SearchField
        kind="choice"
        label="Find an icon"
        placeholder="Find an icon"
        enterKeyHint="search"
        autoCorrect={false}
        submitBehavior={hasKeyboard ? "blurAndSubmit" : "submit"}
        value={typed}
        onChangeText={search}
        onFocus={() => onSearching?.(true)}
        onBlur={() => onSearching?.(false)}
        style={styles.field}
      />
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={[styles.inList, { paddingBottom: foot }]}
      >
        {asked !== "" && found.length === 0 ? (
          <Words kind="text" tone="label" role="status" style={styles.nothing}>
            No icon for that
          </Words>
        ) : (
          <RadioGroup name="Icon">
            {asked === "" ? (
              <Groups suggested={suggested} first={noIcon} {...each} />
            ) : (
              <Found icons={found} {...each} />
            )}
          </RadioGroup>
        )}
      </ScrollView>
    </View>
  );
}

type Shown = {
  icons: ItemIcon[];
  first?: ReactNode;
  picked: ItemIcon | null;
  room: StyleProp<ViewStyle>;
  onPick: (icon: ItemIcon | null) => void;
};

function Groups({
  suggested,
  first,
  ...each
}: Omit<Shown, "icons"> & { suggested: ItemIcon[]; first: ReactNode }) {
  const drawn = useDrawnOverFrames(iconCount);
  const suggests = suggested.length > 0;
  return (
    <>
      {suggests ? <Group title="Suggested" icons={suggested} first={first} {...each} /> : null}
      {groups.map(({ title, icons, before }) =>
        drawn > before ? (
          <Group
            key={title}
            title={title}
            icons={firstOf(icons, drawn - before)}
            first={before > 0 || suggests ? null : first}
            {...each}
          />
        ) : null,
      )}
    </>
  );
}

function Found({ icons, ...each }: Shown) {
  const drawn = useDrawnOverFrames(icons.length);
  return <Icons icons={firstOf(icons, drawn)} {...each} />;
}

function useDrawnOverFrames(icons: number): number {
  const [drawn, setDrawn] = useState(drawnAtFirst);
  useEffect(() => {
    if (drawn >= icons) return;
    const next = requestAnimationFrame(() => setDrawn(drawn + drawnInFrame));
    return () => cancelAnimationFrame(next);
  }, [drawn, icons]);
  return drawn;
}

function firstOf(icons: ItemIcon[], count: number): ItemIcon[] {
  return count < icons.length ? icons.slice(0, count) : icons;
}

const Group = memo(function Group({ title, ...shown }: Shown & { title: string }) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={title}>
      <Words kind="part" role="heading" aria-level={3} style={styles.title}>
        {title}
      </Words>
      <Icons {...shown} />
    </View>
  );
});

function Icons({ icons, first = null, picked, room, onPick }: Shown) {
  const styles = useStyles();
  return (
    <View style={styles.icons}>
      {first}
      {icons.map((icon) => (
        <IconChoice key={icon} icon={icon} isPicked={icon === picked} room={room} onPick={onPick} />
      ))}
    </View>
  );
}

type Pickable<Icon> = Pick<Shown, "room" | "onPick"> & {
  icon: Icon;
  isPicked: boolean;
};

const IconChoice = memo(function IconChoice(props: Pickable<ItemIcon>) {
  const { icon, isPicked } = props;
  return (
    <Choice {...props} label={itemIcons[icon].says}>
      <ItemPicture icon={icon} size={22} tone={isPicked ? "onInk" : "strong"} />
    </Choice>
  );
});

function Choice({
  icon,
  label,
  isPicked,
  room,
  onPick,
  children,
}: Pickable<ItemIcon | null> & { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Radio
      aria-label={label}
      {...keepsCaret}
      isPicked={isPicked}
      onPick={() => onPick(icon)}
      style={room}
    >
      <View {...ringed({ close: true })} style={[styles.icon, isPicked && styles.picked]}>
        {children}
      </View>
    </Radio>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  choices: { flexShrink: 1, minHeight: 0 },
  field: { flexShrink: 0, marginBottom: spacing.close },
  list: {
    flexGrow: 0,
    flexShrink: 1,
    marginTop: -lines.focus,
    marginHorizontal: -lines.focus,
  },
  inList: { paddingTop: lines.focus, paddingHorizontal: lines.focus },
  title: { paddingTop: spacing.beside, paddingBottom: spacing.names, paddingHorizontal: grow(4) },
  icons: { flexDirection: "row", flexWrap: "wrap" },
  icon: {
    height: grow(44),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
  },
  picked: { backgroundColor: colours.ink },
  nothing: { paddingHorizontal: grow(4), paddingVertical: spacing.edge },
}));
