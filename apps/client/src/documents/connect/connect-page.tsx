import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  ScrollView,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { Button } from "../design/button";
import { OwnDesign, stylesFrom, useDesign } from "../design/design";
import { Field } from "../design/field";
import { focusOn } from "../design/focus";
import { Grain, grain } from "../design/grain";
import { elementOf } from "../design/moved-view";
import { ItemDab, OpeningPaint } from "../design/paint";
import { textIn, widths } from "../design/tokens";
import { Words } from "../design/words";
import { addressOf } from "../frame/address";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
import { settingsIds } from "../settings/pages";
import { leaveConnecting } from "./asked-to-connect";
import { Connecting, type ConnectingStep } from "./connecting";
import { connectingCalls } from "./connecting-of-household";

/** Where someone signed in lets an app use Foyer as them: they type the `code` it shows, unless the
 *  app opened this page with it, and say whether to connect it. `onLeave` opens the rest of Foyer,
 *  whose address is in place by then. */
export function ConnectPage({
  code,
  onSignedOut,
  onLeave,
}: {
  code: string;
  onSignedOut: () => void;
  onLeave: () => void;
}) {
  const [connecting] = useState(() => new Connecting(connectingCalls, onSignedOut));
  const step = useStore(connecting.step);
  const [typed, setTyped] = useState(code);
  useEffect(() => {
    connecting.open(code);
  }, [connecting, code]);
  const leaveFor = (address: string) => {
    leaveConnecting(address);
    onLeave();
  };
  switch (step.is) {
    case "looking":
      return <Alone title="" />;
    case "typing":
      return (
        <Alone title="Connect an app">
          <TypeTheCode
            typed={typed}
            onType={setTyped}
            problem={step.problem}
            onContinue={() => connecting.lookUp(typed)}
          />
        </Alone>
      );
    case "asked":
      return (
        <Alone title="Connect this app?">
          <Question asked={step} connecting={connecting} />
        </Alone>
      );
    case "connected":
      return (
        <Alone title="Connected">
          <Say words={`“${step.name}” can use Foyer as you. Go back to it to carry on.`} />
          <Say words="See what it does or remove it in Settings, under Connected apps." />
          <WayOn
            title="Open Connected apps"
            onPress={() => leaveFor(addressOf(settingsIds.connectedApps))}
          />
        </Alone>
      );
    case "declined":
      return (
        <Alone title="Not connected">
          <Say words={`“${step.name}” got nothing, and its code no longer works.`} />
          <Say words="If you didn’t start this, someone may have sent you their code. There’s nothing else to do." />
          <WayOn title="Open Foyer" onPress={() => leaveFor("/")} />
        </Alone>
      );
  }
}

function TypeTheCode({
  typed,
  onType,
  problem,
  onContinue,
}: {
  typed: string;
  onType: (typed: string) => void;
  problem: string | null;
  onContinue: () => void;
}) {
  const styles = useStyles();
  const field = useRef<TextInputInstance>(null);
  const goOn = () => (typed.trim() === "" ? field.current?.focus() : onContinue());
  return (
    <>
      <Say words="Type the code that the other computer shows." />
      <View style={styles.typing}>
        <Field
          ref={field}
          code
          said
          label="Code"
          value={typed}
          onChangeText={onType}
          enterKeyHint="go"
          onSubmitEditing={goOn}
          problem={problem}
        />
        <Button main wide title="Continue" onPress={goOn} />
      </View>
    </>
  );
}

function Question({
  asked: { name, code, problem },
  connecting,
}: {
  asked: Extract<ConnectingStep, { is: "asked" }>;
  connecting: Connecting;
}) {
  const styles = useStyles();
  return (
    <>
      <Say words={`“${name}” is asking to use Foyer as you.`} />
      <View style={styles.code}>
        <Words kind="fieldLabel">Check that it shows this code</Words>
        <Words kind="code">{code}</Words>
      </View>
      <Say words="It will be able to do everything you can, in all your spaces. What it does shows as yours to the others." />
      <Say words="Connect it only if you started this yourself, just now. You can remove it at any time, and undo what it did." />
      <View style={styles.answers}>
        <Button
          main
          wide
          title="Connect"
          onPress={() => connecting.approve(clock.get().timeZone)}
        />
        <Button wide title="Don’t connect" onPress={() => connecting.decline()} />
        {problem ? (
          <Words kind="problem" role="alert">
            {problem}
          </Words>
        ) : null}
      </View>
    </>
  );
}

function WayOn({ title, onPress }: { title: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.wayOn}>
      <Button title={title} onPress={onPress} />
    </View>
  );
}

function Say({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" style={styles.words}>
      {words}
    </Words>
  );
}

/** A page by itself, without the menu: as wide as a phone, or in the middle of a wider screen. The
 *  focus is on its title each time that changes, for a screen reader to say where someone is. */
function Alone({ title, children }: { title: string; children?: ReactNode }) {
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
              <Words kind="placeTitle">{title}</Words>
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
  typing: { gap: spacing.heading, paddingTop: spacing.close, paddingHorizontal: spacing.page },
  code: {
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
