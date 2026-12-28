import { memo, type ReactNode, useRef, useState } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { designInSidebar, OwnDesign, stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { useFocusWhile } from "../design/focus";
import { SpaceMark } from "../design/marks";
import { track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { ScrollView } from "../design/scroll-view";
import { paces } from "../design/tokens";
import { inertWhen } from "../design/views";
import { Words } from "../design/words";
import { OnSpot, useDropSpot } from "./drop-spots";
import { droppingOn } from "./dropping";
import { useFrame } from "./frame-context";
import type { MenuContents, MenuSpace } from "./library";
import { MenuList, SettingsPicture, settingsSay, usePaintReady, usePlaces } from "./menu-list";
import { MenuPicture } from "./menu-row";
import { OfflineCard, useOffline } from "./offline-sign";
import { useOpenThing } from "./open-things";
import { useStore } from "./store";

/** The menu of a wide screen, which stays beside the columns: by name, or once those need the room,
 *  as pictures alone, whose first one opens the names over the columns. */
export const WideMenu = memo(function WideMenu({ shows }: { shows: "names" | "pictures" }) {
  const contents = useFrame().library.useMenu(true, true);
  const offline = useOffline();
  const design = useDesign();
  const styles = useStyles();
  return (
    <OwnDesign design={designInSidebar(design)}>
      {shows === "names" ? (
        <ScrollView
          role="navigation"
          aria-label="Menu"
          showsVerticalScrollIndicator={false}
          style={styles.sidebar}
          contentContainerStyle={styles.names}
        >
          <MenuList contents={contents} offline={offline} />
        </ScrollView>
      ) : (
        <Pictures contents={contents} offline={offline} />
      )}
      {offline?.isOpen ? (
        <OfflineCard
          atFoot={design.edges.bottom + design.sizes.touch}
          style={styles.offline}
          onClose={offline.onClose}
        />
      ) : null}
    </OwnDesign>
  );
});

type Offline = ReturnType<typeof useOffline>;

function Pictures({ contents, offline }: { contents: MenuContents; offline: Offline }) {
  const { library, openSearch } = useFrame();
  const [names, setNames] = useState<"shown" | "leaving" | null>(null);
  const styles = useStyles();
  const place = usePlaces(() => {});
  const { hasBudget, hasHabits, shared, mine, settingsNeeds } = contents;
  usePaintReady(contents);
  return (
    <>
      <ScrollView
        {...inertWhen(names === "shown")}
        role="navigation"
        aria-label="Menu"
        showsVerticalScrollIndicator={false}
        style={styles.strip}
        contentContainerStyle={styles.pictures}
      >
        <PictureOf name="Open the menu" onPress={() => setNames("shown")}>
          <MenuPicture icon="menu" size={23} line="icon" />
        </PictureOf>
        <PictureOf name="Search" onPress={openSearch}>
          <MenuPicture icon="search" />
        </PictureOf>
        <PictureOf name="Today" {...place("today")}>
          <MenuPicture icon="today" size={22} />
        </PictureOf>
        <PictureOf name="Calendar" {...place("calendar")}>
          <MenuPicture icon="calendar" size={22} />
        </PictureOf>
        <PictureOf name="Inbox" {...place("inbox")}>
          <MenuPicture icon="inbox" size={22} />
        </PictureOf>
        {hasBudget ? (
          <PictureOf name="Budget" {...place("budget")}>
            <MenuPicture icon="budget" size={22} />
          </PictureOf>
        ) : null}
        {hasHabits ? (
          <PictureOf name="Habits" {...place("habits")}>
            <MenuPicture icon="habits" size={22} />
          </PictureOf>
        ) : null}
        <View style={styles.apart} />
        <SpacePictures name="Shared spaces" spaces={shared} place={place} />
        {shared.length > 0 && mine.length > 0 ? <View style={styles.between} /> : null}
        <SpacePictures name="Private spaces" spaces={mine} place={place} />
        <PictureOf name="New space" onPress={library.addSpace}>
          <MenuPicture icon="add" size={20} line="icon" tone="label" />
        </PictureOf>
        <View style={styles.rest} />
        {offline ? (
          <PictureOf name="Offline" expanded={offline.isOpen} onPress={offline.onPress}>
            <MenuPicture icon="offline" size={20} line="strong" tone="label" />
          </PictureOf>
        ) : null}
        <PictureOf
          name="Settings"
          says={settingsNeeds ? settingsSay(settingsNeeds) : undefined}
          {...place("settings")}
        >
          <SettingsPicture needsLook={Boolean(settingsNeeds)} />
        </PictureOf>
      </ScrollView>
      <SpotName contents={contents} />
      {names ? (
        <NamesOver
          contents={contents}
          offline={offline}
          leaving={names === "leaving"}
          onLeave={() => setNames("leaving")}
          onLeft={() => setNames(null)}
        />
      ) : null}
    </>
  );
}

function SpacePictures({
  name: ofAll,
  spaces,
  place,
}: {
  name: string;
  spaces: MenuSpace[];
  place: ReturnType<typeof usePlaces>;
}) {
  const styles = useStyles();
  if (spaces.length === 0) return null;
  return (
    <View role="group" aria-label={ofAll} style={styles.group}>
      {spaces.map(({ id, name, hue, icon }) => (
        <PictureOf key={id} name={name} {...place(id)}>
          <SpaceMark icon={icon} hue={hue} size="strip" />
        </PictureOf>
      ))}
    </View>
  );
}

function SpotName({ contents: { shared, mine } }: { contents: MenuContents }) {
  const { library } = useFrame();
  const { colours } = useDesign();
  const styles = useStyles();
  const over = useStore(droppingOn);
  if (over?.kind !== "place") return null;
  const space = [...shared, ...mine].find(({ id }) => id === over.id);
  const name = space?.name ?? library.factsOf(over.id)?.name ?? "";
  return (
    <View aria-hidden style={[styles.spotName, { top: over.top, backgroundColor: colours.ink }]}>
      <Words kind="menuRow" tone="onInk">
        {name}
      </Words>
    </View>
  );
}

function PictureOf({
  name,
  says = name,
  chosen = false,
  expanded,
  spot: spotId,
  onPress,
  children,
}: {
  name: string;
  says?: string | undefined;
  chosen?: boolean;
  expanded?: boolean;
  spot?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const { isOver, spot } = useDropSpot("place", spotId);
  return (
    <Pressable
      {...spot}
      ref={(view: HostInstance | null) => {
        if (view) elementOf(view).title = name;
      }}
      role="button"
      aria-label={says}
      aria-current={chosen ? "page" : undefined}
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [
        styles.picture,
        (chosen || pressed) && styles.chosen,
        isOver && { backgroundColor: colours.ink },
      ]}
    >
      <OnSpot isOver={isOver}>{children}</OnSpot>
    </Pressable>
  );
}

const fades = { opacity: track(0, 1) };

function NamesOver({
  contents,
  offline,
  leaving,
  onLeave: leave,
  onLeft,
}: {
  contents: MenuContents;
  offline: Offline;
  leaving: boolean;
  onLeave: () => void;
  onLeft: () => void;
}) {
  const { grow } = useDesign();
  const styles = useStyles();
  const menu = useRef<HostInstance>(null);
  useFocusWhile(menu, !leaving);
  useOpenThing("layer", !leaving, leave);
  const slides = { translateX: track(grow(-24), 0), opacity: track(0, 1) };
  return (
    <>
      <Entering look={fades} pace={paces.small} leaving={leaving} style={styles.dim}>
        <Pressable
          role="button"
          aria-label="Close the menu"
          onPress={leave}
          style={StyleSheet.absoluteFill}
        />
      </Entering>
      <Entering
        look={slides}
        pace={paces.small}
        leaving={leaving}
        left={onLeft}
        style={styles.over}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.names}>
          <View ref={menu} role="navigation" aria-label="Menu" tabIndex={-1} style={styles.quiet}>
            <MenuList
              contents={contents}
              offline={
                offline && {
                  isOpen: offline.isOpen,
                  onPress: () => {
                    leave();
                    offline.onPress();
                  },
                }
              }
              onLeave={leave}
            />
          </View>
        </ScrollView>
      </Entering>
    </>
  );
}

const useStyles = stylesFrom(({ beside, colours, edges, grow, lines, radii, sizes, spacing }) => ({
  sidebar: { position: "absolute", left: 0, top: 0, bottom: 0, width: beside.sidebar },
  names: {
    paddingTop: edges.top + spacing.page,
    paddingHorizontal: spacing.mark,
    paddingBottom: edges.bottom,
  },
  strip: { position: "absolute", left: 0, top: 0, bottom: 0, width: beside.icons },
  pictures: {
    flexGrow: 1,
    alignItems: "center",
    gap: beside.betweenIcons,
    paddingTop: edges.top + spacing.mark,
    paddingBottom: edges.bottom,
  },
  picture: {
    width: sizes.touch,
    height: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.tool,
  },
  chosen: { backgroundColor: colours.chosen },
  spotName: {
    position: "absolute",
    left: grow(52),
    marginTop: grow(5),
    height: grow(34),
    justifyContent: "center",
    paddingHorizontal: grow(14),
    borderRadius: grow(34),
    pointerEvents: "none",
  },
  apart: { height: spacing.heading },
  group: { alignItems: "center", gap: beside.betweenIcons },
  between: {
    width: sizes.mark,
    height: lines.hair,
    marginVertical: spacing.close,
    backgroundColor: colours.edge,
  },
  rest: { flexGrow: 1 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: colours.lightDim },
  over: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: beside.menu,
    borderRightWidth: lines.hair,
    borderRightColor: colours.edge,
    backgroundColor: colours.desk,
  },
  quiet: { outlineWidth: 0 },
  offline: { left: spacing.heading },
}));
