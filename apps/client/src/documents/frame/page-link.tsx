import type { ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { Text } from "react-native";
import { stylesFrom } from "../design/design";
import { addressOf } from "./address";
import { useFrame } from "./frame-context";
import { thisBrowser } from "./this-browser";

/** Words in longer text that open the page `id`, which slides over the one they're on, or only look
 *  as if they do while someone types there and nothing `opens`. */
export function PageLink({
  id,
  opens = true,
  children,
}: {
  id: string;
  opens?: boolean;
  children: ReactNode;
}) {
  const { places, prepare } = useFrame();
  const styles = useStyles();
  if (!opens) return <Text style={styles.link}>{children}</Text>;
  const link = {
    href: addressOf(id, thisBrowser.pathname()),
    onPointerDown: () => prepare(id, "link"),
  };
  return (
    <Text
      {...link}
      role="link"
      style={[styles.link, styles.opens]}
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
  link: {
    color: colours.ink,
    textDecorationLine: "underline",
    textDecorationColor: colours.underline,
    textDecorationThickness: 1,
    textUnderlineOffset: 4,
  } as object,
  opens: { pointerEvents: "auto" },
}));
