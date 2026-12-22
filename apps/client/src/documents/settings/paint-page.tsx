import { defaultPaint, mixPaint, type PaintValue } from "@foyer/shared/documents";
import { useDeferredValue, useState } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { PaintMixed } from "../design/paint";
import { Slider } from "../design/slider";
import { Words } from "../design/words";
import { PlacePage } from "../frame/paper-page";
import { useHousehold, useSynced } from "../household";

const sliders = [
  { part: "strength", name: "Strength", ends: ["Pale", "Rich"], least: 0.15, most: 0.8 },
  { part: "edges", name: "Edges", ends: ["Crisp", "Bleeding"], least: 0, most: 1 },
  { part: "colours", name: "Colours", ends: ["One", "Many"], least: 0, most: 1 },
  { part: "variety", name: "Variety", ends: ["Calm", "Lively"], least: 0, most: 1 },
] as const;

/** The household's mix of paint, on a page that wears it. It repaints as a slider slides, and
 *  changes for everyone once the slider is let go. */
export function PaintPage() {
  const { sync } = useHousehold();
  const households = useSynced(({ rows }) => rows.household?.paint) ?? defaultPaint;
  const [trying, setTrying] = useState<PaintValue | null>(null);
  const paint = trying ?? households;
  const painted = useDeferredValue(paint);
  const styles = useStyles();
  const set = (changed: Partial<PaintValue>) => {
    sync.make(mixPaint({ ...households, ...changed }));
    setTrying(null);
  };
  return (
    <PaintMixed paint={painted}>
      <PlacePage seed="me_paint" name="Paint" hue="slate">
        <Words kind="text" style={styles.words}>
          The same for the whole household.
        </Words>
        <View style={styles.sliders}>
          {sliders.map(({ part, ...slider }) => (
            <Slider
              key={part}
              {...slider}
              step={0.05}
              value={paint[part]}
              onSlide={(value) => setTrying({ ...households, [part]: value })}
              onSet={(value) => set({ [part]: value })}
            />
          ))}
        </View>
        <View style={styles.shuffle}>
          <Button title="Shuffle" onPress={() => set({ shuffle: households.shuffle + 1 })} />
        </View>
      </PlacePage>
    </PaintMixed>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  sliders: { gap: spacing.close, maxWidth: grow(420), paddingHorizontal: spacing.page },
  shuffle: { alignItems: "flex-start", paddingTop: spacing.edge, paddingHorizontal: spacing.page },
}));
