import { memo } from "react";
import type { Colours } from "./colours";
import { useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { type Icon, icons } from "./icons";
import { type ItemIcon, itemIcons } from "./item-icons";
import { lines } from "./tokens";

type Look = {
  size?: number;
  line?: keyof typeof lines;
  tone?: Extract<keyof Colours, "ink" | "onInk" | "strong" | "label" | "faint" | "pencil">;
};

/** One of the pictures on buttons and in the menu, `size` points wide before it grows with the text,
 *  in the colour `tone` names. */
export const Picture = memo(function Picture({ icon, ...look }: Look & { icon: Icon }) {
  return <Outline outline={icons[icon]} {...look} />;
});

/** An icon people pick, drawn as `Picture` draws those on buttons. */
export const ItemPicture = memo(function ItemPicture({ icon, ...look }: Look & { icon: ItemIcon }) {
  return <Outline outline={itemIcons[icon].outline} {...look} />;
});

function Outline({ outline, size = 24, line = "icon", tone = "ink" }: Look & { outline: string }) {
  const design = useDesign();
  const width = design.grow(size);
  return (
    <Drawing width={width} height={width} box={[24, 24]}>
      <Path d={outline} stroke={design.colours[tone]} strokeWidth={lines[line]} />
    </Drawing>
  );
}
