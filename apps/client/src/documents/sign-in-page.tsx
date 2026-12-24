import { View } from "react-native";
import { Button } from "./design/button";
import { stylesFrom } from "./design/design";
import { Grain, grain } from "./design/grain";
import { OpeningPaint } from "./design/paint";
import { Words } from "./design/words";

/** What someone sees before Foyer opens: its name under a watercolour, what went wrong if anything
 *  did, or else what signing in is for when that isn't Foyer itself, and one button that goes on. In
 *  development builds of the iPad app, another signs in without Google. */
export function SignInPage({
  problem,
  reason,
  goesOn,
  onPress,
  onWithoutGoogle,
}: {
  problem?: string | undefined;
  reason?: string | undefined;
  goesOn: string;
  onPress: () => void;
  onWithoutGoogle?: (() => void) | undefined;
}) {
  const styles = useStyles();
  return (
    <View role="main" style={[styles.page, grain]}>
      <Grain />
      <OpeningPaint />
      <Words kind="appName" role="heading" aria-level={1} style={styles.name}>
        Foyer
      </Words>
      {problem ? (
        <Words kind="text" tone="ink" role="alert" style={styles.words}>
          {problem}
        </Words>
      ) : reason ? (
        <Words kind="text" tone="ink" style={styles.words}>
          {reason}
        </Words>
      ) : null}
      <Button title={goesOn} main large onPress={onPress} />
      {onWithoutGoogle ? (
        <View style={styles.without}>
          <Button title="Sign in without Google" onPress={onWithoutGoogle} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, spacing }) => ({
  page: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.page + spacing.beside,
    backgroundColor: colours.paper,
  },
  name: { marginBottom: spacing.page + spacing.close },
  words: { maxWidth: grow(300), marginBottom: spacing.page, textAlign: "center" },
  without: { marginTop: spacing.page },
}));
