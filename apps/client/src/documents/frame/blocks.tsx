import { Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { grain } from "../design/grain";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { writtenDown } from "../design/views";
import { Words } from "../design/words";
import type { WideLayout } from "./columns";
import { OnSpot, useDropSpot } from "./drop-spots";
import { useFrame } from "./frame-context";
import { levelAt, type Trail } from "./trail";

/** The levels of a wide screen that no longer fit, side by side with the columns after them: each a
 *  block at the left edge with its name down it, which goes back up to it. */
export function Blocks({ trail, layout }: { trail: Trail; layout: WideLayout }) {
  const { beside } = useDesign();
  const styles = useStyles();
  if (layout.blocks.length === 0) return null;
  return (
    <View
      role="navigation"
      aria-label="Levels above"
      style={[styles.blocks, { left: layout.blocksLeft, top: beside.top, bottom: beside.bottom }]}
    >
      {layout.blocks.map(({ id, index }) => (
        <Block key={id} id={id} index={index} level={levelAt(trail, index)} />
      ))}
    </View>
  );
}

function Block({ id, index, level }: { id: string; index: number; level: number }) {
  const { library, places } = useFrame();
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const { isOver, spot } = useDropSpot("level", id);
  const { name, hue } = library.useFacts(id) ?? { name: "", hue: "inbox" as const };
  const { levels, levelEdge } = colours.hues[hue];
  const colour = { backgroundColor: levels[level] ?? levels.at(-1), borderColor: levelEdge };
  const comes = { translateX: track(grow(-28), 0), opacity: track(0.3, 1) };
  return (
    <Entering look={comes} pace={paces.block} style={styles.place}>
      <Pressable
        {...spot}
        role="button"
        aria-label={`Go to ${name}`}
        onPress={() => places.goUpTo(index)}
        style={[
          styles.block,
          grain,
          colour,
          isOver && { backgroundColor: colours.ink, borderColor: colours.ink },
        ]}
      >
        <OnSpot isOver={isOver}>
          <library.PageMark id={id} />
          <Words kind="block" numberOfLines={1} style={[styles.name, writtenDown]}>
            {name}
          </Words>
        </OnSpot>
      </Pressable>
    </Entering>
  );
}

const useStyles = stylesFrom(({ beside, lines, spacing }) => ({
  blocks: { position: "absolute", width: beside.block, gap: beside.blockGap, zIndex: 21 },
  place: { flex: 1, minHeight: 0 },
  block: {
    flex: 1,
    minHeight: 0,
    alignItems: "center",
    gap: spacing.row,
    paddingTop: spacing.mark,
    paddingBottom: spacing.beside,
    borderWidth: lines.hair,
    borderRadius: beside.blockCorner,
    overflow: "hidden",
  },
  name: { flex: 1, minHeight: 0 },
}));
