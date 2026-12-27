import { mixPaint, type PaintValue } from "@foyer/shared";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { PaintMixed } from "../design/paint";
import { Slider } from "../design/slider";
import { Words } from "../design/words";
import { PlacePage } from "../frame/paper-page";
import { Store, useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import { useHouseholdsPaint } from "../household/households-paint";
import { PaintTrial } from "./paint-trial";

const sliders = [
  { part: "strength", name: "Strength", ends: ["Pale", "Rich"], least: 0.15, most: 0.8 },
  { part: "edges", name: "Edges", ends: ["Crisp", "Bleeding"], least: 0, most: 1 },
  { part: "colours", name: "Colours", ends: ["One", "Many"], least: 0, most: 1 },
  { part: "variety", name: "Variety", ends: ["Calm", "Lively"], least: 0, most: 1 },
  { part: "grain", name: "Grain", ends: ["Smooth", "Grainy"], least: 0, most: 1 },
  { part: "rims", name: "Rims", ends: ["Faint", "Dark"], least: 0, most: 1 },
  { part: "blooms", name: "Blooms", ends: ["None", "Many"], least: 0, most: 1 },
] as const;

type MixBeingTried = Store<PaintValue | null>;

/** The household's mix of paint, on a page that wears it. It repaints as a slider slides, and
 *  changes for everyone once the slider is let go. As one slides, only it and the paint render. */
export function PaintPage() {
  const [trying] = useState((): MixBeingTried => new Store<PaintValue | null>(null));
  const styles = useStyles();
  return (
    <PaintedAsTried trying={trying}>
      <PlacePage seed="me_paint" name="Paint" hue="slate">
        <Words kind="text" style={styles.words}>
          The same for the whole household.
        </Words>
        <View style={styles.sliders}>
          {sliders.map((slider) => (
            <PaintSlider key={slider.part} trying={trying} {...slider} />
          ))}
        </View>
        <View style={styles.shuffle}>
          <Shuffle trying={trying} />
        </View>
        <PaintTrial trying={trying} />
      </PlacePage>
    </PaintedAsTried>
  );
}

function PaintedAsTried({ trying, children }: { trying: MixBeingTried; children: ReactNode }) {
  const households = useHouseholdsPaint();
  return <PaintMixed paint={useStore(trying) ?? households}>{children}</PaintMixed>;
}

function PaintSlider({
  trying,
  part,
  ...slider
}: { trying: MixBeingTried } & (typeof sliders)[number]) {
  const household = useHousehold();
  const households = useHouseholdsPaint();
  const value = useRead(trying, (tried) => (tried ?? households)[part]);
  return (
    <Slider
      {...slider}
      step={0.05}
      value={value}
      onSlide={(next) => trying.set({ ...households, [part]: next })}
      onSet={(next) => {
        if (next !== households[part]) household.make(mixPaint({ ...households, [part]: next }));
        trying.set(null);
      }}
    />
  );
}

function Shuffle({ trying }: { trying: MixBeingTried }) {
  const household = useHousehold();
  const households = useHouseholdsPaint();
  const shuffle = () => {
    household.make(mixPaint({ ...households, shuffle: households.shuffle + 1 }));
    trying.set(null);
  };
  return <Button title="Shuffle" onPress={shuffle} />;
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  sliders: { gap: spacing.close, maxWidth: grow(420), paddingHorizontal: spacing.page },
  shuffle: { alignItems: "flex-start", paddingTop: spacing.edge, paddingHorizontal: spacing.page },
}));
