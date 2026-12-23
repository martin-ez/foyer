import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { type HostInstance, ScrollView, View } from "react-native";
import { stylesFrom } from "../design/design";
import { useFocusWhile } from "../design/focus";
import { usePreparePaint } from "../design/paint";
import { whenStill } from "../design/stillness";
import { lines } from "../design/tokens";
import { inertWhen, unseen } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import { ArchivedSpaces } from "./menu-archived";
import { MenuPicture, MenuRow } from "./menu-row";
import { MenuSpaces } from "./menu-spaces";

/** The menu, under the page: search, the places everyone has, the household's spaces, and settings.
 *  `open` lets it take touches and the focus, and `seen` says any of it is in sight. */
export const Menu = memo(function Menu({
  open,
  seen,
  onClose,
}: {
  open: boolean;
  seen: boolean;
  onClose: () => void;
}) {
  const { library, places, openSearch } = useFrame();
  const { leftToday, inInbox, spaces, archived, settingsNeeds } = library.useMenu(open);
  const rootId = useSyncExternalStore(places.place.follow, () => places.place.get().trail[0].id);
  const styles = useStyles();
  const menu = useRef<HostInstance>(null);
  useFocusWhile(menu, open);
  usePaintReady(["calendar", "inbox", ...spaces.map(({ id }) => id), "settings"]);
  const place = (id: string) => ({
    chosen: rootId === id,
    onPress: () => {
      onClose();
      places.goTo([{ id, way: "place" }]);
    },
  });
  return (
    <View {...inertWhen(!open)} style={[styles.menu, !seen && unseen]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.contents}>
        <View ref={menu} role="navigation" aria-label="Menu" tabIndex={-1} style={styles.quiet}>
          <Words kind="wordmark" style={styles.wordmark}>
            Foyer
          </Words>
          <MenuRow
            icon={<MenuPicture icon="search" />}
            name="Search"
            onPress={() => {
              onClose();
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
          <Words kind="detail" role="heading" aria-level={2} style={styles.spaces}>
            Spaces
          </Words>
          <MenuSpaces spaces={spaces} place={place} />
          <MenuRow
            icon={<MenuPicture icon="add" size={20} line="icon" tone="label" />}
            name="New space"
            quiet
            onPress={() => {
              onClose();
              library.addSpace();
            }}
          />
          {archived.length > 0 ? <ArchivedSpaces spaces={archived} isSeen={seen} /> : null}
          <View style={styles.apart} />
          <MenuRow
            icon={
              <View>
                <MenuPicture icon="settings" size={20} line="strong" />
                {settingsNeeds ? <View style={styles.dot} /> : null}
              </View>
            }
            name="Settings"
            {...(settingsNeeds ? { says: `Settings, ${settingsNeeds}` } : {})}
            {...place("settings")}
          />
        </View>
      </ScrollView>
    </View>
  );
});

function usePaintReady(ids: string[]) {
  const { library } = useFrame();
  const preparePaint = usePreparePaint();
  const painted = JSON.stringify(ids);
  useEffect(() => {
    const drops = (JSON.parse(painted) as string[]).map((id) =>
      whenStill(() => {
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

const useStyles = stylesFrom(({ colours, edges, grow, sizes, spacing }) => ({
  menu: { position: "absolute", left: 0, top: 0, bottom: 0, width: sizes.menu },
  contents: {
    paddingTop: edges.top + spacing.edge + 1,
    paddingLeft: spacing.beside,
    paddingRight: spacing.edge,
    paddingBottom: edges.bottom + spacing.edge,
  },
  quiet: { outlineWidth: 0 },
  wordmark: { paddingHorizontal: spacing.mark, paddingBottom: spacing.heading },
  spaces: {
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
