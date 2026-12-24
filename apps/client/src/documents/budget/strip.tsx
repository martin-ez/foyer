import { memo, useDeferredValue } from "react";
import { Pressable, View } from "react-native";
import { ChartPart } from "../design/chart-part";
import { stylesFrom } from "../design/design";
import { opensWithEnter } from "../design/views";
import { useFrame } from "../frame/frame-context";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { budgetOf, leftOf, type StripFacts, stripOf } from "./budget-now";
import { Money } from "./money";

const whole = 100;

/** What comes in each month as a strip, cut by the kinds it goes to, with how much is left under
 *  it, or how much too much goes out. A tap on a part opens its kind. It draws a change just after
 *  the rows do, so that a row lands without waiting for it. */
export function Strip() {
  const { today } = useClock();
  const facts = useView((view) => {
    const now = budgetOf(view, today);
    return now && { ...stripOf(now), left: leftOf(now) };
  });
  const later = useDeferredValue(facts);
  return later && <DrawnStrip facts={later} />;
}

const DrawnStrip = memo(function DrawnStrip({
  facts,
}: {
  facts: StripFacts & { left: ReturnType<typeof leftOf> };
}) {
  const { open: openPage, prepare } = useFrame();
  const styles = useStyles();
  const { parts, incomeEnds, left } = facts;
  const rest = 1 - parts.reduce((sum, { share }) => sum + share, 0);
  const shape = parts.map(({ id, share }) => `${id} ${share}`).join();
  return (
    <>
      {parts.length > 0 ? (
        <View role="group" aria-label="Where it goes" style={styles.strip}>
          {parts.map(({ id, hue, share, says }) => {
            const open = () => openPage(id, "row");
            return (
              <Pressable
                key={id}
                role="link"
                aria-label={says}
                onPressIn={() => prepare(id, "row")}
                onPress={open}
                {...opensWithEnter(open)}
                style={[styles.part, { flexGrow: share * whole }]}
              >
                <ChartPart hue={hue} shape={shape} large style={styles.painted} />
              </Pressable>
            );
          })}
          {rest > 0 ? <View style={{ flexBasis: 0, flexGrow: rest * whole }} /> : null}
          {incomeEnds === null ? null : (
            <View
              role="img"
              aria-label="What comes in ends here"
              style={[styles.incomeEnds, { left: `${incomeEnds * whole}%` }]}
            />
          )}
        </View>
      ) : null}
      {left ? (
        <View style={styles.left}>
          <Money
            two={left}
            kind="left"
            strong="leftAmount"
            tone={left.isOver ? "red" : undefined}
            after={` ${left.rest}`}
            style={styles.leftWords}
          />
        </View>
      ) : null}
    </>
  );
});

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  strip: {
    flexDirection: "row",
    gap: grow(3),
    height: sizes.strip,
    marginHorizontal: spacing.page,
    padding: grow(3),
    borderWidth: lines.hair,
    borderColor: colours.stripEdge,
    borderRadius: radii.strip,
    backgroundColor: colours.strip,
  },
  part: { flexBasis: 0, minWidth: grow(6), height: "100%" },
  painted: { flex: 1 },
  incomeEnds: {
    position: "absolute",
    top: grow(-6),
    bottom: grow(-6),
    width: lines.strong,
    borderRadius: lines.hair,
    backgroundColor: colours.ink,
    pointerEvents: "none",
  },
  left: {
    alignItems: "flex-end",
    paddingTop: grow(7),
    paddingHorizontal: spacing.page,
  },
  leftWords: { textAlign: "right" },
}));
