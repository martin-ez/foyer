import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { stylesFrom, useDesign } from "../../design/design";
import { Picture } from "../../design/picture";
import { running } from "../../design/tokens";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useSaidAsItChanges } from "../../frame/said-as-it-changes";
import { usesMouse } from "../desk";

/** A number with a button to lower it and one to raise it, from `least` to `most`. Holding one runs
 *  through the numbers, which `onRun` hears of, and `onPick` takes the one it stops at. With a mouse
 *  it can be typed too. `counts` says to screen readers what it's a number of, such as "weeks". */
export function Stepper({
  counts,
  value,
  least,
  most,
  onRun,
  onPick,
}: {
  counts: string;
  value: number;
  least: number;
  most: number;
  onRun: (value: number | null) => void;
  onPick: (value: number) => void;
}) {
  const { text } = useDesign();
  const styles = useStyles();
  const [typing, setTyping] = useState<string | null>(null);
  const [isHeld, setIsHeld] = useState(false);
  const said = useSaidAsItChanges(String(value));
  const from = useRef(value);
  const at = useRef(value);
  const runs = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(runs.current), []);
  const canGo = (by: number, now: number) => (by < 0 ? now > least : now < most);
  const run = (by: number) => {
    from.current = value;
    at.current = value;
    const step = () => {
      if (!canGo(by, at.current)) return;
      at.current += by;
      onRun(at.current);
    };
    step();
    runs.current = setInterval(step, running.each);
    setIsHeld(true);
  };
  const stop = () => {
    if (runs.current === undefined) return;
    clearInterval(runs.current);
    runs.current = undefined;
    setIsHeld(false);
    onRun(null);
    if (at.current !== from.current) onPick(at.current);
  };
  const takeTyped = () => {
    const typed = typing?.trim() ?? "";
    setTyping(null);
    if (!/^\d+$/.test(typed)) return;
    const picked = Math.min(Math.max(Number(typed), least), most);
    if (picked !== value) onPick(picked);
  };
  const button = (by: number, says: string) => {
    const goes = canGo(by, value);
    return (
      <Pressable
        role="button"
        aria-label={`${says} ${counts}`}
        disabled={!goes && !isHeld}
        {...keepsCaret}
        delayLongPress={running.after}
        onPress={() => goes && onPick(value + by)}
        onLongPress={() => goes && run(by)}
        onPressOut={stop}
        style={[styles.button, !goes && styles.ended]}
      >
        <Picture icon={by < 0 ? "less" : "add"} size={17} line="strong" />
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper}>
      {button(-1, "Fewer")}
      {usesMouse() ? (
        <TextInput
          aria-label={`How many ${counts}`}
          value={typing ?? String(value)}
          selectTextOnFocus
          onChangeText={setTyping}
          onBlur={takeTyped}
          onSubmitEditing={takeTyped}
          style={[text.stepped, styles.number, styles.typed]}
        />
      ) : (
        <Words kind="stepped" {...said} style={styles.number}>
          {value}
        </Words>
      )}
      {button(1, "More")}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, spacing }) => ({
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.row },
  button: {
    width: grow(36),
    height: grow(36),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: grow(18),
    backgroundColor: colours.choices,
  },
  ended: { opacity: 0.35 },
  number: { minWidth: grow(26), textAlign: "center" },
  typed: { width: grow(34) },
}));
