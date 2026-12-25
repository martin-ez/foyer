import { use } from "react";
import type { Hue } from "../design/colours";
import type { ItemIcon } from "../design/item-icons";
import { SpaceMark } from "../design/marks";
import { Picture } from "../design/picture";
import { PageTrailContext, useFrame } from "../frame/frame-context";
import { useClock } from "../household/clock";
import { daysInSentence } from "../household/date-words";
import { deletePage, skipFromPage } from "../household/deleting";
import { useHousehold, useView } from "../household/household-context";
import { dateOpened } from "../household/skipping";
import type { At, Panel } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { MenuChoice, MenuList, PageMenu } from "./page-menu";

/** The menu of the item whose title is `at`, with its icon, unless it's a task, the space it's in,
 *  what skips the date it was opened from, when it has others, and what deletes it. */
export function ItemMenu({
  at,
  task,
  space,
}: {
  at: At;
  task: boolean;
  space: { name: string; hue: Hue; icon: ItemIcon | null };
}) {
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  const trail = use(PageTrailContext);
  const clock = useClock();
  const date = useView((view) => dateOpened(view, trail));
  return (
    <PageMenu says="More for this page" label="This page">
      {(close) => {
        const open = (panel: Panel) => {
          close();
          editor.openFor(at, panel);
        };
        return (
          <MenuList>
            {task ? null : (
              <MenuChoice
                mark={<Picture icon="smile" size={20} line="strong" />}
                title="Icon"
                opens
                onPress={() => open("icon")}
              />
            )}
            <MenuChoice
              mark={<SpaceMark icon={space.icon} hue={space.hue} />}
              title="Space"
              value={space.name || "No name"}
              opens
              onPress={() => open("space")}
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
                deletePage(editor, household, places, at.id);
              }}
            />
          </MenuList>
        );
      }}
    </PageMenu>
  );
}
