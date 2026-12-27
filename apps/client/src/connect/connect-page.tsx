import { useEffect, useRef, useState } from "react";
import { type TextInputInstance, View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Field } from "../design/field";
import { addressOf } from "../frame/address";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
import { settingsIds } from "../settings/pages";
import { answerApp, leaveConnecting } from "./asked-to-connect";
import { type AskedToConnect, Connecting } from "./connecting";
import { ConnectingApp } from "./connecting-app";
import { connectingAppCalls, connectingCalls } from "./connecting-of-household";
import { Alone, Question, Say, WayOn } from "./page-parts";

type Asked<How> = {
  asked: How;
  onSignedOut: () => void;
  leaveFor: (address: string) => void;
};

/** Where someone signed in lets an app use Foyer as them, and says whether to connect it. They type
 *  the code it shows, unless it opened this page with it or signs in by itself. `onLeave` opens the
 *  rest of Foyer, whose address is in place by then. */
export function ConnectPage({
  asked,
  onSignedOut,
  onLeave,
}: {
  asked: AskedToConnect;
  onSignedOut: () => void;
  onLeave: () => void;
}) {
  const leaveFor = (address: string) => {
    leaveConnecting(address);
    onLeave();
  };
  const rest = { onSignedOut, leaveFor };
  return asked.by === "code" ? (
    <ConnectByCode asked={asked.code} {...rest} />
  ) : (
    <ConnectByItself asked={asked.query} {...rest} />
  );
}

function ConnectByCode({ asked: code, onSignedOut, leaveFor }: Asked<string>) {
  const [connecting] = useState(() => new Connecting(connectingCalls, onSignedOut));
  const step = useStore(connecting.step);
  const [typed, setTyped] = useState(code);
  useEffect(() => {
    connecting.open(code);
  }, [connecting, code]);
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
          <Question
            who={`“${step.name}”`}
            label="Check that it shows this code"
            shown={step.code}
            problem={step.problem}
            onConnect={() => connecting.approve(clock.get().timeZone)}
            onDecline={() => connecting.decline()}
          />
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

function ConnectByItself({ asked, onSignedOut, leaveFor }: Asked<string>) {
  const [connecting] = useState(
    () => new ConnectingApp(asked, connectingAppCalls, { signedOut: onSignedOut, answerApp }),
  );
  const step = useStore(connecting.step);
  useEffect(() => {
    connecting.open();
  }, [connecting]);
  const openFoyer = <WayOn title="Open Foyer" onPress={() => leaveFor("/")} />;
  switch (step.is) {
    case "looking":
      return <Alone title="" />;
    case "unreachable":
      return (
        <Alone title="Connect an app">
          <Say words="Foyer couldn’t be reached. Check your connection and try again." />
          <WayOn title="Try again" onPress={() => connecting.open()} />
        </Alone>
      );
    case "unknown":
      return (
        <Alone title="Not connected">
          <Say words="Foyer couldn’t tell which app opened this page, so it won’t connect it." />
          <Say words="If you were adding Foyer to Claude, start again from there. Another AI app can use a key instead, which you make in Settings, under Connected apps." />
          {openFoyer}
        </Alone>
      );
    case "asked":
      return (
        <Alone title="Connect this app?">
          <Question
            who={`“${step.app.name}”, from ${step.app.publisher},`}
            label="Your answer goes to"
            shown={step.app.goesTo || "This computer"}
            problem={step.problem}
            onConnect={() => connecting.approve(clock.get().timeZone)}
            onDecline={() => connecting.decline()}
          />
        </Alone>
      );
    case "approved":
      return (
        <Alone title="Almost connected">
          <Say
            words={`“${step.name}” does the rest by itself once it opens. If it doesn’t open, start again from there.`}
          />
          {openFoyer}
        </Alone>
      );
    case "declined":
      return (
        <Alone title="Not connected">
          <Say words={`“${step.name}” got nothing. There’s nothing else to do.`} />
          {openFoyer}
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

const useStyles = stylesFrom(({ spacing }) => ({
  typing: { gap: spacing.heading, paddingTop: spacing.close, paddingHorizontal: spacing.page },
}));
