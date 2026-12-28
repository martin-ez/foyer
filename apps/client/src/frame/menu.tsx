import { memo, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { stylesFrom } from "../design/design";
import { useFocusWhile } from "../design/focus";
import { ScrollView } from "../design/scroll-view";
import { inertWhen, unseen } from "../design/views";
import { useFrame } from "./frame-context";
import { MenuList } from "./menu-list";

/** The menu of a phone, under the page. `open` lets it take touches and the focus, and `seen` says
 *  any of it is in sight. */
export const Menu = memo(function Menu({
  open,
  seen,
  onClose,
}: {
  open: boolean;
  seen: boolean;
  onClose: () => void;
}) {
  const contents = useFrame().library.useMenu(open, seen);
  const styles = useStyles();
  const menu = useRef<HostInstance>(null);
  useFocusWhile(menu, open);
  return (
    <View {...inertWhen(!open)} style={[styles.menu, !seen && unseen]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.contents}>
        <View ref={menu} role="navigation" aria-label="Menu" tabIndex={-1} style={styles.quiet}>
          <MenuList contents={contents} seen={seen} onLeave={onClose} />
        </View>
      </ScrollView>
    </View>
  );
});

const useStyles = stylesFrom(({ edges, sizes, spacing }) => ({
  menu: { position: "absolute", left: 0, top: 0, bottom: 0, width: sizes.menu },
  contents: {
    paddingTop: edges.top + spacing.edge + 1,
    paddingLeft: spacing.beside,
    paddingRight: spacing.edge,
    paddingBottom: edges.bottom + spacing.edge,
  },
  quiet: { outlineWidth: 0 },
}));
