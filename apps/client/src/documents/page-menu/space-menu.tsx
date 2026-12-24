import { useState } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { IconChoices } from "../design/icon-choices";
import { SpaceTab } from "../design/marks";
import { Picture } from "../design/picture";
import { useFrame } from "../frame/frame-context";
import { archiveSpace } from "../household/archiving";
import { useHousehold, useView } from "../household/household-context";
import { hueOf, iconOfSpace } from "../household/item-facts";
import { useEditor } from "../writing/editor-context";
import { ColourChoices, colourName } from "./colour-choices";
import { MenuChoice, MenuPart, PageMenu } from "./page-menu";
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
  const styles = useStyles();
  const [part, setPart] = useState<"colour" | "icon" | "who" | null>(null);
  const { hue, icon, isShared, hidesDone } = useView((view) => {
    const { space } = view.item(spaceId) ?? {};
    return {
      hue: hueOf(view, spaceId),
      icon: iconOfSpace(view, spaceId),
      isShared: space?.shared ?? false,
      hidesDone: space?.showDone === false,
    };
  });
  const goBack = () => setPart(null);
  return (
    <>
      <View style={part !== null && styles.hidden}>
        <MenuChoice
          mark={<SpaceTab hue={hue} size="tall" />}
          title="Colour"
          value={colourName(hue)}
          opens
          onPress={() => setPart("colour")}
        />
        <MenuChoice
          mark={<Picture icon={icon ?? "smile"} size={20} line="strong" />}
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
      </View>
      {part === "colour" ? (
        <MenuPart title="Colour" onBack={goBack}>
          <ColourChoices spaceId={spaceId} colour={hue} />
        </MenuPart>
      ) : null}
      {part === "icon" ? (
        <MenuPart title="Icon" onBack={goBack}>
          <IconChoices
            picked={icon}
            none={<SpaceTab hue={hue} size="tall" onInk={icon === null} />}
            saysNone="No icon, only its colour"
            style={styles.icons}
            room={styles.icon}
            onPick={(picked) => editor.setSpaceIcon(spaceId, picked)}
          />
        </MenuPart>
      ) : null}
      {part === "who" ? <WhoSees spaceId={spaceId} onBack={goBack} /> : null}
    </>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  hidden: { display: "none" },
  icons: { paddingTop: grow(2), paddingBottom: spacing.close, paddingHorizontal: grow(4) },
  icon: { width: "16.66%", minWidth: grow(36), padding: grow(1) },
}));
