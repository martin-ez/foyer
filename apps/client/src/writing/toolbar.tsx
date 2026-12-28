import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { View } from "react-native";
import { BudgetTools, type OnBudget } from "../budget/budget-tools";
import { Card } from "../design/card";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Circle, Drawing, Path } from "../design/drawing";
import { icons } from "../design/icons";
import { ItemOutline, SpaceTab } from "../design/marks";
import { Picture } from "../design/picture";
import { ScrollView } from "../design/scroll-view";
import { lines, type TextKind } from "../design/tokens";
import { styleOfRun } from "../design/typed";
import { Words } from "../design/words";
import { useStore } from "../frame/store";
import { useRead } from "../household/household-context";
import type { On } from "./editor";
import { useEditor } from "./editor-context";
import { type LineType, typeName } from "./line-types";
import { MarkTool, PictureMark, Tool, useToolColour } from "./tool";

/** What the toolbar needs to know of the row or the title someone is on. */
export type OnFacts = {
  type: LineType;
  isItem: boolean;
  isPicture: boolean;
  /** Whether it's the name of a space. */
  isSpace: boolean;
  /** The date in few words, or null without one. */
  date: string | null;
  space: { name: string; hue: Hue };
  /** What a row of the Budget is, or null anywhere else. */
  budget: OnBudget | null;
};

/** The tools for a line's words, for those chosen in it, or for an item or a picture, in one row
 *  that ends in Undo. On a space's name there are none. One that `floats` is only as wide as its
 *  tools, whose words give way in a narrow column. */
export function Toolbar({
  on,
  facts,
  floats = false,
}: {
  on: On;
  facts: OnFacts;
  floats?: boolean;
}) {
  const editor = useEditor();
  const styles = useStyles();
  const tools = facts.budget ? (
    <BudgetTools on={on} facts={facts.budget} floats={floats} />
  ) : facts.isPicture ? (
    <OnPicture on={on} hue={facts.space.hue} />
  ) : facts.isSpace ? null : facts.isItem ? (
    <OnItem on={on} facts={facts} floats={floats} />
  ) : on.from === on.to ? (
    <OnLine on={on} facts={facts} />
  ) : (
    <OnChosenWords on={on} hue={facts.space.hue} floats={floats} />
  );
  if (floats) {
    return (
      <Card role="toolbar" aria-label="Tools" style={styles.floating}>
        {tools}
        <UndoTool />
      </Card>
    );
  }
  return (
    <View role="toolbar" aria-label="Tools" style={styles.toolbar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        style={styles.tools}
        contentContainerStyle={styles.inRow}
      >
        {tools}
      </ScrollView>
      <UndoTool />
      <MarkTool label="Stop typing" onPress={() => editor.stop()}>
        <Picture icon="stopTyping" size={22} line="strong" tone="label" />
      </MarkTool>
    </View>
  );
}

function UndoTool() {
  const editor = useEditor();
  const can = useStore(editor.canTakeBack);
  return (
    <MarkTool label="Undo the last thing" can={can} onPress={() => editor.takeBack()}>
      <Picture icon="undo" size={20} line="strong" tone="label" />
    </MarkTool>
  );
}

function OnItem({
  on,
  facts: { type, date, space },
  floats,
}: {
  on: On;
  facts: OnFacts;
  floats: boolean;
}) {
  const editor = useEditor();
  const { inside, out } = editor.placesFor(on);
  const { panel } = on;
  return (
    <>
      <TypeTool on={on} type={type} shrinks={floats && "last"} hue={space.hue} />
      <Tool
        mark={<PictureMark icon="calendar" isSet={date !== null} isOpen={panel === "date"} />}
        word={date ?? "Date"}
        label={date ? `Date: ${date}` : "Give it a date"}
        isSet={date !== null}
        isOpen={panel === "date"}
        shrinks
        hue={space.hue}
        onPress={() => editor.openPanel("date")}
      />
      <Tool
        mark={<SpaceTab hue={space.hue} />}
        word={space.name}
        label={`Space: ${space.name}`}
        isSet
        isOpen={panel === "space"}
        shrinks
        hue={space.hue}
        onPress={() =>
          type === "habit" ? editor.moves.sayWhyTheyStay([on.id]) : editor.openPanel("space")
        }
      />
      {inside ? (
        <MarkTool label="Put it inside the one above" onPress={() => editor.putInside()}>
          <Picture icon="putInside" size={20} line="strong" tone="label" />
        </MarkTool>
      ) : null}
      {out ? (
        <MarkTool label="Take it out" onPress={() => editor.takeOut()}>
          <Picture icon="takeOut" size={20} line="strong" tone="label" />
        </MarkTool>
      ) : null}
    </>
  );
}

function OnLine({ on, facts: { type, space } }: { on: On; facts: OnFacts }) {
  const editor = useEditor();
  const becomesLink = useRead(editor.linking, (linking) => linking?.takesLine ?? false);
  const { hue } = space;
  return (
    <>
      <TypeTool on={on} type={becomesLink ? "link" : type} shrinks hue={hue} />
      {on.paper.onlyWords ? null : (
        <Tool
          mark={<PictureMark icon="calendar" />}
          word="Date"
          label="Give it a date"
          hue={hue}
          onPress={() => editor.openPanel("date")}
        />
      )}
    </>
  );
}

function OnPicture({ on, hue }: { on: On; hue: Hue }) {
  const editor = useEditor();
  return (
    <>
      <Tool
        mark={<PictureMark icon="openPicture" />}
        word="Open"
        label="Open the picture"
        hue={hue}
        onPress={() => editor.pictures.open(on)}
      />
      <Tool
        mark={<PictureMark icon="delete" />}
        word="Delete"
        label="Delete the picture"
        hue={hue}
        onPress={() => editor.deleteOn(on)}
      />
    </>
  );
}

function OnChosenWords({ on, hue, floats }: { on: On; hue: Hue; floats: boolean }) {
  const editor = useEditor();
  const [bold, italic] = [editor.hasStyle(on, "bold"), editor.hasStyle(on, "italic")];
  return (
    <>
      <Tool
        mark={<Words kind="toolSet">B</Words>}
        word="Bold"
        label="Bold"
        isSet={bold}
        shrinks={floats}
        hue={hue}
        onPress={() => editor.setStyle("bold")}
      />
      <Tool
        mark={
          <Words kind="toolSet" style={styleOfRun({ bold: false, italic: true })}>
            I
          </Words>
        }
        word="Italic"
        label="Italic"
        isSet={italic}
        shrinks={floats}
        hue={hue}
        onPress={() => editor.setStyle("italic")}
      />
      <LinkTool shrinks={floats} hue={hue} />
      {on.paper.onlyWords ? null : <TaskTool shrinks={floats} hue={hue} />}
    </>
  );
}

function TypeTool({
  on,
  type,
  shrinks = false,
  hue,
}: {
  on: On;
  type: LineType;
  shrinks?: boolean | "last";
  hue: Hue;
}) {
  const editor = useEditor();
  const isSet = type !== LineKind.TEXT;
  const isOpen = on.panel === "type";
  return (
    <Tool
      mark={<TypeMark type={type} isOpen={isOpen} />}
      word={typeName(type)}
      label={`Type: ${typeName(type)}`}
      isSet={isSet}
      isOpen={isOpen}
      shrinks={shrinks}
      hue={hue}
      {...(type === "habit" ? {} : { onPress: () => editor.openPanel("type") })}
    />
  );
}

const letters: Partial<Record<LineType, { says: string; kind: TextKind }>> = {
  [LineKind.TEXT]: { says: "Aa", kind: "tool" },
  [LineKind.HEADING]: { says: "H", kind: "toolHeading" },
  [LineKind.SMALL_HEADING]: { says: "H", kind: "toolSmallHeading" },
  [LineKind.BULLET]: { says: "•", kind: "toolBullet" },
  [LineKind.NUMBER]: { says: "1.", kind: "toolSet" },
};

function TypeMark({ type, isOpen }: { type: LineType; isOpen: boolean }) {
  const letter = letters[type];
  const { colours } = useDesign();
  if (letter) {
    const isPlain = type === LineKind.TEXT;
    return (
      <Words kind={letter.kind} {...(isOpen && isPlain ? { tone: "strong" } : {})}>
        {letter.says}
      </Words>
    );
  }
  if (type === "task" || type === "habit") return <TaskRing isSet />;
  if (type === "link") return <Picture icon="link" size={18} line="leading" />;
  return type === "page" || type === "event" ? (
    <ItemOutline is={type} colour={colours.ink} />
  ) : null;
}

function LinkTool({ shrinks, hue }: { shrinks: boolean; hue: Hue }) {
  const editor = useEditor();
  return (
    <Tool
      mark={<PictureMark icon="link" />}
      word="Link"
      label="Link something"
      shrinks={shrinks}
      hue={hue}
      onPress={() => editor.link()}
    />
  );
}

function TaskTool({ shrinks, hue }: { shrinks: boolean; hue: Hue }) {
  const editor = useEditor();
  return (
    <Tool
      mark={<TaskRing />}
      word="Task"
      label="Make it a task"
      shrinks={shrinks}
      hue={hue}
      onPress={() => editor.makeTask(true)}
    />
  );
}

function TaskRing({ isSet = false }: { isSet?: boolean }) {
  const { colours, grow } = useDesign();
  const colour = useToolColour(isSet, false);
  return (
    <Drawing width={grow(18)} height={grow(18)} box={[22, 22]}>
      <Circle
        cx="11"
        cy="11"
        r={isSet ? 10.5 : 9.5}
        fill={isSet ? colour : "none"}
        stroke={isSet ? "none" : colour}
        strokeWidth={lines.strong}
      />
      <Path
        d={icons.check}
        stroke={isSet ? colours.paper : colour}
        strokeWidth={isSet ? lines.tick : lines.strong}
      />
    </Drawing>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, sizes }) => ({
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    height: sizes.toolbar,
    paddingRight: grow(4),
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
    backgroundColor: colours.paper,
  },
  floating: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    maxWidth: "100%",
    height: sizes.footToolbar,
    gap: grow(2),
    paddingHorizontal: grow(5),
    borderRadius: sizes.footToolbar,
  },
  tools: { flex: 1, minWidth: 0 },
  inRow: { alignItems: "center", width: "100%", gap: grow(4), paddingLeft: grow(8) },
}));
