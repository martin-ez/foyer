import { type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { type HostInstance, useWindowDimensions, View } from "react-native";
import { Button } from "../design/button";
import { OwnDesign, stylesFrom, useDesign } from "../design/design";
import { focusOn } from "../design/focus";
import { Grain, grain } from "../design/grain";
import { elementOf } from "../design/moved-view";
import { ItemDab, OpeningPaint } from "../design/paint";
import { ScrollView } from "../design/scroll-view";
import { textIn, widths } from "../design/tokens";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";

/** Asks whether to connect the app that `who` names. `shown`, under its label, is what someone
 *  checks before saying yes. */
export function Question({
  who,
  label,
  shown,
  problem,
  onConnect,
  onDecline,
}: {
  who: string;
  label: string;
  shown: string;
  problem: string | null;
  onConnect: () => void;
  onDecline: () => void;
}) {
  const styles = useStyles();
  return (
    <>
      <Say words={`${who} is asking to use Foyer as you.`} />
      <View style={styles.shown}>
        <Words kind="fieldLabel">{label}</Words>
        <Words kind="code">{shown}</Words>
      </View>
      <Say words="It will be able to do everything you can, in all your spaces. What it does shows as yours to the others." />
      <Say words="Connect it only if you started this yourself, just now. You can remove it at any time, and undo what it did." />
      <View style={styles.answers}>
        <Button main wide title="Connect" onPress={onConnect} />
        <Button wide title="Don’t connect" onPress={onDecline} />
        {problem ? (
          <Words kind="problem" role="alert">
            {problem}
          </Words>
        ) : null}
      </View>
    </>
  );
}

/** The one button of a step that asks nothing. */
export function WayOn({ title, onPress }: { title: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.wayOn}>
      <Button title={title} onPress={onPress} />
    </View>
  );
}

/** What a step says. */
export function Say({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" style={styles.words}>
      {words}
    </Words>
  );
}

/** A page of its own, with no menu, whose title is read out when it changes. */
export function Alone({ title, children }: { title: string; children?: ReactNode }) {
  const design = useDesign();
  const isWide = useWindowDimensions().width >= widths.two;
  const own = useMemo(
    () => (isWide ? { ...design, text: textIn(design.colours, design.scale, "column") } : design),
    [design, isWide],
  );
  const { alone, edges } = design;
  const styles = useStyles();
  const heading = useRef<HostInstance>(null);
  const said = useRef(title);
  useLayoutEffect(() => {
    if (said.current !== title && heading.current) focusOn(elementOf(heading.current));
    said.current = title;
  }, [title]);
  const place = {
    paddingTop: edges.top + (isWide ? alone.wideTop : alone.top),
    paddingBottom: edges.bottom,
    ...(isWide && { width: alone.width }),
  };
  return (
    <View role="main" style={[styles.page, grain]}>
      <Grain />
      {isWide ? (
        <OpeningPaint hue="slate" top />
      ) : (
        <ItemDab seed="connect" hue="slate" done={false} />
      )}
      <OwnDesign design={own}>
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.column, place]}>
          {title === "" ? null : (
            <View ref={heading} role="heading" aria-level={1} tabIndex={-1} style={styles.title}>
              <WholeWords words={title} kind="placeTitle">
                {(shown) => <Words kind="placeTitle">{shown}</Words>}
              </WholeWords>
            </View>
          )}
          {children}
        </ScrollView>
      </OwnDesign>
    </View>
  );
}

const over = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

const useStyles = stylesFrom(({ colours, spacing }) => ({
  page: { ...over, backgroundColor: colours.paper },
  scroll: over,
  column: { width: "100%", alignSelf: "center" },
  title: {
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.beside,
    outlineStyle: "none",
  } as object,
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  shown: {
    paddingTop: spacing.wideButtons,
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.page,
  },
  answers: {
    gap: spacing.wideButtons,
    paddingTop: spacing.wideButtons,
    paddingHorizontal: spacing.page,
  },
  wayOn: {
    alignItems: "flex-start",
    paddingTop: spacing.close,
    paddingHorizontal: spacing.page,
  },
}));
