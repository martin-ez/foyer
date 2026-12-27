import { useState } from "react";
import { stylesFrom, useDesign } from "../design/design";
import { IconChoices } from "../design/icon-choices";
import { SpaceTab } from "../design/marks";
import { ItemPicture, Picture } from "../design/picture";
import { useFrame } from "../frame/frame-context";
import { archiveSpace } from "../household/archiving";
import { useHousehold, useView } from "../household/household-context";
import { hueOf, iconOfSpace, spaceName } from "../household/item-facts";
import { useEditor } from "../writing/editor-context";
import { ColourChoices, colourName } from "./colour-choices";
import { MenuChoice, MenuList, MenuPart, PageMenu } from "./page-menu";
import { WhoSees } from "./who-sees";

/** The menu of a space, with its colour, its icon, who sees it, whether its page shows its done
 *  tasks, and what archives it. */
export function SpaceMenu({ spaceId }: { spaceId: string }) {
  return (
    <PageMenu says="More for this space" label="This space">
      {(close) => <OfSpace spaceId={spaceId} close={close} />}
    </PageMenu>
  );
}

function OfSpace({ spaceId, close }: { spaceId: string; close: () => void }) {
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  const { spacing } = useDesign();
  const styles = useStyles();
  const [part, setPart] = useState<"colour" | "icon" | "who" | null>(null);
  const { name, hue, icon, isShared, hidesDone } = useView((view) => {
    const { space } = view.item(spaceId) ?? {};
    return {
      name: spaceName(view, spaceId),
      hue: hueOf(view, spaceId),
      icon: iconOfSpace(view, spaceId),
      isShared: space?.shared ?? false,
      hidesDone: space?.showDone === false,
    };
  });
  const goBack = () => setPart(null);
  return (
    <>
      <MenuList isHidden={part !== null}>
        <MenuChoice
          mark={<SpaceTab hue={hue} size="tall" />}
          title="Colour"
          value={colourName(hue)}
          opens
          onPress={() => setPart("colour")}
        />
        <MenuChoice
          mark={
            icon ? (
              <ItemPicture icon={icon} size={20} line="strong" />
            ) : (
              <Picture icon="smile" size={20} line="strong" />
            )
          }
          title="Icon"
          opens
          onPress={() => setPart("icon")}
        />
        <MenuChoice
          mark={<Picture icon={isShared ? "everyone" : "onlyYou"} size={20} line="strong" />}
          title="Who sees it"
          value={isShared ? "Shared" : "Only you"}
          opens
          onPress={() => setPart("who")}
        />
        <MenuChoice
          mark={<Picture icon="hideDone" size={20} line="strong" />}
          title={hidesDone ? "Show done tasks" : "Hide done tasks"}
          onPress={() => {
            close();
            editor.setSpaceShowDone(spaceId, hidesDone);
          }}
        />
        <MenuChoice
          mark={<Picture icon="archive" size={20} line="strong" />}
          title="Archive"
          onPress={() => {
            close();
            archiveSpace(editor, household, places, spaceId);
          }}
        />
      </MenuList>
      {part === "colour" ? (
        <MenuPart title="Colour" onBack={goBack}>
          <MenuList>
            <ColourChoices
              colour={hue}
              onPick={(colour) => editor.setSpaceColour(spaceId, colour)}
            />
          </MenuList>
        </MenuPart>
      ) : null}
      {part === "icon" ? (
        <MenuPart title="Icon" onBack={goBack}>
          <IconChoices
            title={name}
            picked={icon}
            none={<SpaceTab hue={hue} size="tall" onInk={icon === null} />}
            saysNone="No icon, only its colour"
            style={styles.icons}
            room={styles.icon}
            foot={spacing.close}
            onPick={(picked) => editor.setSpaceIcon(spaceId, picked)}
          />
        </MenuPart>
      ) : null}
      {part === "who" ? <WhoSees spaceId={spaceId} onBack={goBack} /> : null}
    </>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  icons: { maxHeight: grow(620), marginHorizontal: spacing.beside },
  icon: { width: "16.66%", minWidth: grow(36), padding: grow(1) },
}));
