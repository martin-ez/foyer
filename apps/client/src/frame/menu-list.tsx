import { useEffect, useSyncExternalStore } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { usePreparePaint } from "../design/paint";
import { lines } from "../design/tokens";
import { whenUntouched } from "../design/untouched";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import type { MenuContents } from "./library";
import { ArchivedSpaces } from "./menu-archived";
import { MenuPicture, MenuRow } from "./menu-row";
import { MenuSpaces } from "./menu-spaces";

/** What's in the menu: search, the places everyone has, the spaces the household shares, those only
 *  this person sees, and settings, with what a wide screen says there while it's `offline`.
 *  `onLeave` is called before any of it leads somewhere. */
export function MenuList({
  contents,
  seen = true,
  onLeave = () => {},
  offline = null,
}: {
  contents: MenuContents;
  /** Whether any of it is in sight. */
  seen?: boolean;
  onLeave?: () => void;
  offline?: { isOpen: boolean; onPress: () => void } | null;
}) {
  const { library, openSearch } = useFrame();
  const { leftToday, inInbox, hasBudget, hasHabits } = contents;
  const { shared, mine, archived, settingsNeeds } = contents;
  const styles = useStyles();
  const place = usePlaces(onLeave);
  usePaintReady(contents);
  return (
    <>
      <Words kind="wordmark" style={styles.wordmark}>
        Foyer
      </Words>
      <MenuRow
        icon={<MenuPicture icon="search" />}
        name="Search"
        onPress={() => {
          onLeave();
          openSearch();
        }}
      />
      <MenuRow
        icon={<MenuPicture icon="today" />}
        name="Today"
        count={leftToday}
        {...place("today")}
      />
      <MenuRow icon={<MenuPicture icon="calendar" />} name="Calendar" {...place("calendar")} />
      <MenuRow
        icon={<MenuPicture icon="inbox" />}
        name="Inbox"
        count={inInbox}
        {...place("inbox")}
      />
      {hasBudget ? (
        <MenuRow icon={<MenuPicture icon="budget" />} name="Budget" {...place("budget")} />
      ) : null}
      {hasHabits ? (
        <MenuRow icon={<MenuPicture icon="habits" />} name="Habits" {...place("habits")} />
      ) : null}
      {shared.length > 0 ? <Heading says="Shared spaces" /> : null}
      {shared.length > 0 ? <MenuSpaces spaces={shared} place={place} /> : null}
      {mine.length > 0 ? <Heading says="Private spaces" /> : null}
      {mine.length > 0 ? <MenuSpaces spaces={mine} place={place} /> : null}
      {shared.length + mine.length === 0 ? <Heading says="Spaces" /> : null}
      <MenuRow
        icon={<MenuPicture icon="add" size={20} line="icon" tone="label" />}
        name="New space"
        quiet
        onPress={() => {
          onLeave();
          library.addSpace();
        }}
      />
      {archived.length > 0 ? <ArchivedSpaces spaces={archived} isSeen={seen} /> : null}
      <View style={styles.apart} />
      {offline ? (
        <MenuRow
          icon={<MenuPicture icon="offline" size={20} line="strong" tone="label" />}
          name="Offline"
          quiet
          expanded={offline.isOpen}
          onPress={offline.onPress}
        />
      ) : null}
      <MenuRow
        icon={<SettingsPicture needsLook={Boolean(settingsNeeds)} />}
        name="Settings"
        {...(settingsNeeds ? { says: settingsSay(settingsNeeds) } : {})}
        {...place("settings")}
      />
    </>
  );
}

function Heading({ says }: { says: string }) {
  const styles = useStyles();
  return (
    <Words kind="detail" role="heading" aria-level={2} style={styles.heading}>
      {says}
    </Words>
  );
}

/** What screen readers say of Settings while something in it needs a look. */
export function settingsSay(needs: string): string {
  return `Settings, ${needs}`;
}

/** The picture of Settings, with a dot while something in it `needsLook`. */
export function SettingsPicture({ needsLook }: { needsLook: boolean }) {
  const styles = useStyles();
  return (
    <View>
      <MenuPicture icon="settings" size={20} line="strong" />
      {needsLook ? <View style={styles.dot} /> : null}
    </View>
  );
}

/** Gives, for each place and space of the menu, whether someone is in it, and what goes there once
 *  `onLeave` is called. */
export function usePlaces(
  onLeave: () => void,
): (id: string) => { chosen: boolean; spot: string; onPress: () => void } {
  const { places } = useFrame();
  const rootId = useSyncExternalStore(places.place.follow, () => places.place.get().trail[0].id);
  return (id) => ({
    chosen: rootId === id,
    spot: id,
    onPress: () => {
      onLeave();
      places.goToPlace(id);
    },
  });
}

/** Paints the places and the spaces of the menu ahead of time, so that each opens at once. */
export function usePaintReady({ hasBudget, hasHabits, shared, mine }: MenuContents) {
  const { library } = useFrame();
  const preparePaint = usePreparePaint();
  const painted = JSON.stringify([
    "calendar",
    "inbox",
    ...(hasBudget ? ["budget"] : []),
    ...(hasHabits ? ["habits"] : []),
    ...[...shared, ...mine].map(({ id }) => id),
    "settings",
  ]);
  useEffect(() => {
    const drops = (JSON.parse(painted) as string[]).map((id) =>
      whenUntouched(() => {
        const facts = library.factsOf(id);
        if (facts) preparePaint(facts.seed, facts.hue);
      }),
    );
    return () => {
      for (const drop of drops) drop();
    };
  }, [painted, library, preparePaint]);
}

const dotRing = lines.strong;

const useStyles = stylesFrom(({ colours, grow, sizes, spacing }) => ({
  wordmark: { paddingHorizontal: spacing.mark, paddingBottom: spacing.heading },
  heading: {
    paddingTop: spacing.page,
    paddingHorizontal: spacing.mark,
    paddingBottom: spacing.close,
  },
  apart: { height: spacing.edge },
  dot: {
    position: "absolute",
    right: grow(-2) - dotRing,
    top: grow(-2) - dotRing,
    width: sizes.dot + dotRing * 2,
    height: sizes.dot + dotRing * 2,
    borderRadius: sizes.dot,
    borderWidth: dotRing,
    borderColor: colours.desk,
    backgroundColor: colours.red,
  },
}));
