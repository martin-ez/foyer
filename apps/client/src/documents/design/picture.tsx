import { memo } from "react";
import type { Colours } from "./colours";
import { useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { type Icon, icons } from "./icons";
import { lines } from "./tokens";

/** One of the pictures on buttons and in the menu, `size` points wide before it grows with the
 *  text, in the colour `tone` names. */
export const Picture = memo(function Picture({
  icon,
  size = 24,
  line = "icon",
  tone = "ink",
}: {
  icon: Icon;
  size?: number;
  line?: keyof typeof lines;
  tone?: Extract<keyof Colours, "ink" | "onInk" | "label" | "faint" | "pencil">;
}) {
  const design = useDesign();
  const width = design.grow(size);
  return (
    <Drawing width={width} height={width} box={[24, 24]}>
      <Path d={icons[icon]} stroke={design.colours[tone]} strokeWidth={lines[line]} />
    </Drawing>
  );
});
