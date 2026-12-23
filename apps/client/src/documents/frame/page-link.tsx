import type { ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { Text } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { underlined } from "../design/typed";
import { addressOf } from "./address";
import { useFrame } from "./frame-context";
import { thisBrowser } from "./this-browser";

/** Words in longer text that open the page `id`, which slides over the one they're on, or only look
 *  as if they do while someone types there and nothing `opens`. They're underlined in the colour of
 *  the space the page is in. */
export function PageLink({
  id,
  hue,
  opens = true,
  children,
}: {
  id: string;
  hue: Hue;
  opens?: boolean;
  children: ReactNode;
}) {
  const { places, prepare } = useFrame();
  const { colours } = useDesign();
  const styles = useStyles();
  const line = underlined(colours.hues[hue].link);
  if (!opens) return <Text style={[styles.link, line]}>{children}</Text>;
  const link = {
    href: addressOf(id, thisBrowser.pathname()),
    onPointerDown: () => prepare(id, "link"),
  };
  return (
    <Text
      {...link}
      role="link"
      style={[styles.link, line, styles.opens]}
      onPress={(event: GestureResponderEvent) => {
        const { metaKey, ctrlKey, shiftKey } = event as unknown as MouseEvent;
        if (metaKey || ctrlKey || shiftKey) return;
        event.preventDefault();
        places.open(id, "link");
      }}
    >
      {children}
    </Text>
  );
}

const useStyles = stylesFrom(({ colours }) => ({
  link: { color: colours.ink },
  opens: { pointerEvents: "auto" },
}));
