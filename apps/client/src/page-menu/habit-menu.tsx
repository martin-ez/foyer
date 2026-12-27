import { use, useState } from "react";
import { SpaceTab } from "../design/marks";
import { Picture } from "../design/picture";
import { PageTrailContext, useFrame } from "../frame/frame-context";
import { showQuiltDay } from "../habits/quilt-at";
import { useClock } from "../household/clock";
import { daysInSentence } from "../household/date-words";
import { deletePage, skipFromPage } from "../household/deleting";
import { useHousehold, useView } from "../household/household-context";
import { hueOfItem } from "../household/item-facts";
import { dateOpened } from "../household/skipping";
import type { At } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { ColourChoices, colourName } from "./colour-choices";
import { MenuChoice, MenuList, MenuPart, PageMenu } from "./page-menu";

/** The menu of the habit whose title is `at`, with its colour, its icon, what skips the date it was
 *  opened from, when it has others, and what deletes it. One that was deleted can be started again,
 *  or lose its days too. */
export function HabitMenu({ at }: { at: At }) {
  const isDeleted = useView((view) => view.item(at.id)?.habit?.endedAt !== undefined);
  return (
    <PageMenu says="More for this page" label="This page">
      {(close) =>
        isDeleted ? <OfDeleted at={at} close={close} /> : <OfHabit at={at} close={close} />
      }
    </PageMenu>
  );
}

type Shown = { at: At; close: () => void };

function OfHabit({ at, close }: Shown) {
  const { id } = at;
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  const trail = use(PageTrailContext);
  const clock = useClock();
  const [isColour, setColour] = useState(false);
  const date = useView((view) => dateOpened(view, trail));
  const hue = useView((view) => {
    const item = view.item(id);
    return item ? hueOfItem(view, item) : "habits";
  });
  return (
    <>
      <MenuList isHidden={isColour}>
        <MenuChoice
          mark={<SpaceTab hue={hue} size="tall" />}
          title="Colour"
          value={colourName(hue)}
          opens
          onPress={() => setColour(true)}
        />
        <MenuChoice
          mark={<Picture icon="smile" size={20} line="strong" />}
          title="Icon"
          opens
          onPress={() => {
            close();
            editor.openFor(at, "icon");
          }}
        />
        {date ? (
          <MenuChoice
            mark={<Picture icon="skip" size={20} line="strong" />}
            title={`Skip ${daysInSentence(date.when, clock)}`}
            onPress={() => {
              close();
              skipFromPage(editor, household, places, date);
            }}
          />
        ) : null}
        <MenuChoice
          mark={<Picture icon="delete" size={20} line="strong" />}
          title="Delete"
          onPress={() => {
            close();
            showQuiltDay();
            deletePage(editor, household, places, id);
          }}
        />
      </MenuList>
      {isColour ? (
        <MenuPart title="Colour" onBack={() => setColour(false)}>
          <MenuList>
            <ColourChoices colour={hue} onPick={(colour) => editor.setHabitColour(id, colour)} />
          </MenuList>
        </MenuPart>
      ) : null}
    </>
  );
}

function OfDeleted({ at: { id }, close }: Shown) {
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  return (
    <MenuList>
      <MenuChoice
        mark={<Picture icon="habits" size={20} line="strong" />}
        title="Start it again"
        onPress={() => {
          close();
          showQuiltDay();
          editor.startHabitAgain(id);
        }}
      />
      <MenuChoice
        mark={<Picture icon="delete" size={20} line="strong" />}
        title="Remove its days too"
        onPress={() => {
          close();
          showQuiltDay();
          deletePage(editor, household, places, id);
        }}
      />
    </MenuList>
  );
}
