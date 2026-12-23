import { type ReactNode, type RefObject, use, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { MovedView } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { Picture } from "../design/picture";
import type { Turning } from "../design/turning";
import { inertWhen, scrollsDown, sidesClipped } from "../design/views";
import { Words } from "../design/words";
import { Page, PlaceTitle } from "./paper-page";
import { emptyParts, PagePartsContext, useFading } from "./parts";

/** One of the sheets a page turns between, such as a month: its title, and what's beside that. Their
 *  ids sort as the sheets do. */
export type Sheet = { id: string; name: string; beside?: string | undefined };

/** The page of a place that turns to the side, as a month does into the next one. The title goes
 *  with what's on the page, while the paint and the bar stay. */
export function TurningPage({
  seed,
  hue,
  at,
  sheets,
  turning,
  buttons,
  over,
  isWhole = false,
  children,
}: {
  seed: string;
  hue: Hue;
  /** Which of the sheets is shown. */
  at: string;
  /** The sheets drawn, in order. */
  sheets: readonly Sheet[];
  turning: Turning;
  buttons: ReactNode;
  /** What stays over the sheets while they turn, such as something someone holds. */
  over?: ReactNode;
  /** Whether its sheets are as wide as its column. */
  isWhole?: boolean;
  children: (id: string, isShown: boolean) => ReactNode;
}) {
  const styles = useStyles();
  const shown = sheets.find(({ id }) => id === at);
  const paint = { seed, hue };
  return (
    <Page
      name={shown?.name ?? ""}
      paint={paint}
      behind={<PlacePaint {...paint} />}
      end={buttons}
      isWhole={isWhole}
    >
      <View
        ref={turning.view as RefObject<never>}
        {...turning.swipes}
        style={[styles.window, sidesClipped, scrollsDown]}
      >
        <MovedView motion={turning.shift.motion} look={turning.shift.look} style={styles.window}>
          {sheets.map((sheet) => (
            <View
              key={sheet.id}
              {...inertWhen(sheet.id !== at)}
              aria-hidden={sheet.id !== at}
              style={[
                styles.sheet,
                sheet.id !== at && [
                  StyleSheet.absoluteFill,
                  sheet.id < at ? styles.before : styles.after,
                ],
              ]}
            >
              <SheetParts isShown={sheet.id === at}>
                <PlaceTitle name={sheet.name} beside={sheet.beside} />
                <Rest>{children(sheet.id, sheet.id === at)}</Rest>
              </SheetParts>
            </View>
          ))}
        </MovedView>
        {over}
      </View>
    </Page>
  );
}

function SheetParts({ isShown, children }: { isShown: boolean; children: ReactNode }) {
  const ofPage = use(PagePartsContext);
  const own = useRef(emptyParts()).current;
  return <PagePartsContext value={isShown ? ofPage : own}>{children}</PagePartsContext>;
}

function Rest({ children }: { children: ReactNode }) {
  const fading = useFading();
  const styles = useStyles();
  return (
    <View ref={fading} style={styles.window}>
      {children}
    </View>
  );
}

/** The buttons in the bar of a page that turns: back to today, once it isn't shown, and to the one
 *  before and the one after. */
export function TurnButtons({
  before,
  after,
  onTurn,
  onToday,
}: {
  before: string;
  after: string;
  onTurn: (by: number) => void;
  /** Goes to today, or null while it's shown. */
  onToday: (() => void) | null;
}) {
  const styles = useStyles();
  return (
    <View style={styles.buttons}>
      {onToday ? (
        <Pressable role="button" onPress={onToday} style={styles.today}>
          <Words kind="button">Today</Words>
        </Pressable>
      ) : null}
      <PictureButton label={before} onPress={() => onTurn(-1)} style={styles.arrow}>
        <Picture icon="back" size={20} line="strong" />
      </PictureButton>
      <PictureButton
        label={after}
        onPress={() => onTurn(1)}
        style={[styles.arrow, styles.lastArrow]}
      >
        <Picture icon="next" size={20} line="strong" />
      </PictureButton>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  window: { flexGrow: 1 },
  sheet: { flexGrow: 1 },
  before: { left: "-100%", right: "100%" },
  after: { left: "100%", right: "-100%" },
  buttons: { flexDirection: "row", alignItems: "center", marginRight: grow(-4) },
  today: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.beside },
  arrow: { minWidth: grow(40) },
  lastArrow: { marginLeft: grow(-4) },
}));
