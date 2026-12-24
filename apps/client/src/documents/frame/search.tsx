import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { Card } from "../design/card";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { typeIn } from "../design/focus";
import { Grain, grain } from "../design/grain";
import type { Icon } from "../design/icons";
import { useKeyboardHeight } from "../design/keyboard";
import { track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { useTopColour } from "../design/page-look";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { clipped, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { fitOf } from "./columns";
import { useFrame } from "./frame-context";
import type { Found } from "./library";
import { named } from "./messages";
import { openThings, useOpenThing } from "./open-things";
import { useStore } from "./store";

const shown = { opacity: track(0, 1) };

const shownFirst = 5;
const shownAtMost = 50;
const fewestToAdd = 2;

/** Search, over the whole page, or on a wide screen, as a card over it: what was opened lately, and
 *  then what has the `words` someone types, which `onWords` hears. What's found opens on the page
 *  where it lives, at the line that says it. */
export function Search({
  words: atFirst,
  onWords,
  onClose,
}: {
  words: string;
  onWords: (words: string) => void;
  onClose: () => void;
}) {
  const { library, places } = useFrame();
  const { colours, text } = useDesign();
  const isWide = fitOf(useWindowDimensions().width) > 1;
  const styles = useStyles();
  const [words, setWords] = useState(atFirst);
  const [showsAll, setShowsAll] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  useOpenThing("layer", true, onClose);
  useTopColour(isWide ? null : colours.paper);
  const field = useRef<TextInputInstance>(null);
  useLayoutEffect(() => {
    if (field.current) typeIn(field.current);
  }, []);
  const isOnline = useStore(library.connection.online);
  const asked = words.trim();
  const isAsking = Array.from(asked).length >= fewestToAdd;
  const found = useMemo(
    () => (isAsking ? library.search(asked).slice(0, shownAtMost) : library.opened()),
    [library, asked, isAsking],
  );
  const open = ({ id, line }: Found) => {
    const way = library.wayTo(id);
    if (!way) return;
    places.goTo(way);
    if (line?.id) library.tintLine(id, line.id);
  };
  const type = (typed: string) => {
    setWords(typed);
    onWords(typed);
    setShowsAll(false);
    setPicked(null);
  };
  const add = () => {
    type("");
    openThings.closeAll();
    library.addToInbox(asked);
  };
  const row = (each: Found): Choice => ({
    key: `${each.id} ${each.line?.id ?? ""}`,
    go: () => open(each),
    row: <library.FoundRow found={each} onOpen={() => open(each)} />,
  });
  const offer = (key: string, icon: Icon, title: string, go: () => void): Choice => ({
    key,
    go,
    row: <OfferRow icon={icon} title={title} onPress={go} />,
  });
  const choices = [
    ...found.slice(0, shownFirst).map(row),
    ...(isAsking ? [offer("add", "add", `Add ${named(asked)} to your Inbox`, add)] : []),
    ...(showsAll ? found.slice(shownFirst).map(row) : []),
    ...(found.length > shownFirst && !showsAll
      ? [offer("more", "unfold", "More results", () => setShowsAll(true))]
      : []),
  ];
  const press = ({ key, isComposing }: { key: string; isComposing?: boolean }): boolean => {
    if (isComposing) return false;
    if (key === "Escape") {
      places.back();
      return true;
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (by !== undefined) {
      const last = choices.length - 1;
      setPicked((before) => Math.max(0, Math.min(last, before === null ? 0 : before + by)));
      return true;
    }
    if (key !== "Enter") return false;
    const choice = picked === null ? found[0] && choices[0] : choices[picked];
    choice?.go();
    return true;
  };
  return (
    <Entering look={shown} pace={paces.small} style={StyleSheet.absoluteFill}>
      <SearchPlace onClose={onClose}>
        <View style={[styles.top, !isWide && styles.underEdge]}>
          <View style={styles.field}>
            <Picture icon="search" size={20} tone="label" />
            <TextInput
              ref={field}
              aria-label="Search"
              aria-activedescendant={picked === null ? undefined : idAt(picked)}
              placeholder="Search everything"
              placeholderTextColor={colours.label}
              enterKeyHint="go"
              autoComplete="off"
              value={words}
              onChangeText={type}
              onKeyPress={(event) => {
                if (press(event.nativeEvent)) event.preventDefault();
              }}
              style={[text.menuRow, styles.input]}
            />
          </View>
          <Pressable role="button" onPress={onClose} style={styles.close}>
            <Words kind="button">Close</Words>
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={[styles.found, !isWide && styles.overEdge]}
          keyboardShouldPersistTaps="handled"
        >
          {isOnline ? null : (
            <Words kind="detail" role="status" style={styles.says}>
              You’re offline, so this searches what’s on this device.
            </Words>
          )}
          {isAsking || found.length === 0 ? null : (
            <Words kind="detail" role="heading" aria-level={2} style={styles.says}>
              Opened lately
            </Words>
          )}
          {isAsking && found.length === 0 ? (
            <Words kind="text" tone="label" role="status" style={styles.nothing}>
              Nothing has those words.
            </Words>
          ) : null}
          {choices.map(({ key, row }, index) => (
            <Pickable key={key} id={idAt(index)} picked={index === picked}>
              {row}
            </Pickable>
          ))}
        </ScrollView>
      </SearchPlace>
    </Entering>
  );
}

function SearchPlace({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { beside } = useDesign();
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const it = { role: "dialog", "aria-label": "Search" } as const;
  if (fitOf(width) === 1) {
    return (
      <View {...it} style={[styles.search, grain]}>
        <Grain />
        {children}
      </View>
    );
  }
  const room = height - keyboard - beside.bottom;
  const top = Math.min(beside.aboveSearch, Math.max(beside.top, room - beside.search));
  return (
    <View style={styles.behind}>
      <Pressable aria-hidden tabIndex={-1} onPress={onClose} style={StyleSheet.absoluteFill} />
      <Card
        {...it}
        style={[
          styles.card,
          clipped,
          { marginTop: top, height: Math.min(beside.search, room - top) },
        ]}
      >
        {children}
      </Card>
    </View>
  );
}

type Choice = { key: string; go: () => void; row: ReactNode };

function idAt(index: number): string {
  return `found-${index}`;
}

function Pickable({ id, picked, children }: { id: string; picked: boolean; children: ReactNode }) {
  const styles = useStyles();
  const row = useRef<HostInstance>(null);
  useEffect(() => {
    if (picked && row.current) elementOf(row.current).scrollIntoView({ block: "nearest" });
  }, [picked]);
  return (
    <View ref={row} id={id}>
      {picked ? <View style={styles.picked} /> : null}
      {children}
    </View>
  );
}

function OfferRow({ icon, title, onPress }: { icon: Icon; title: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable role="button" onPress={onPress} {...opensWithEnter(onPress)} style={styles.offer}>
      <View style={styles.icon}>
        <Picture icon={icon} size={20} line="icon" tone="label" />
      </View>
      <Words kind="item" tone="label" numberOfLines={1} style={styles.title}>
        {title}
      </Words>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ beside, colours, edges, grow, lines, radii, sizes, spacing }) => ({
  search: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
  top: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.close,
    paddingLeft: spacing.edge,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rule,
  },
  underEdge: { paddingTop: edges.top + spacing.close },
  behind: { ...StyleSheet.absoluteFill, alignItems: "center", backgroundColor: colours.lightDim },
  card: { width: beside.search, maxWidth: "100%", borderRadius: radii.dialog },
  field: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    height: sizes.touch,
    paddingHorizontal: spacing.edge,
    borderWidth: lines.hair,
    borderColor: colours.edge,
    borderRadius: radii.button,
    backgroundColor: colours.card,
  },
  input: { flex: 1, minWidth: 0, height: "100%", outlineWidth: 0 },
  close: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.edge },
  found: { paddingTop: spacing.close, paddingBottom: spacing.heading },
  overEdge: { paddingBottom: edges.bottom + spacing.heading },
  says: { paddingHorizontal: spacing.page, paddingVertical: spacing.close },
  nothing: { paddingHorizontal: spacing.page, paddingVertical: spacing.edge },
  picked: {
    position: "absolute",
    top: lines.hair,
    bottom: lines.hair,
    left: grow(8),
    right: grow(8),
    borderRadius: radii.tool,
    backgroundColor: colours.selected,
  },
  offer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    minHeight: sizes.menuRow,
    marginTop: spacing.close,
    paddingHorizontal: spacing.page,
  },
  icon: { width: sizes.mark, alignItems: "center" },
  title: { flex: 1, minWidth: 0 },
}));
