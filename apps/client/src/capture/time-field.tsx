import DateTimePicker from "@react-native-community/datetimepicker";
import { StyleSheet, View } from "react-native";
import { Button } from "../design/buttons";
import { Picture } from "../design/pictures";
import { colours, sizes, spacing } from "../design/tokens";
import { nextWholeHour } from "./when-picking";

/** A time of day, as in 19:00, or "" for none, named `label` for screen readers and set with the
 *  system's own compact picker, which opens from it. With no time it's a button that sets the
 *  next whole hour, for the picker to start from. */
export function TimeField({
  label,
  time,
  onChange,
}: {
  label: string;
  time: string;
  onChange: (time: string) => void;
}) {
  if (time === "") {
    return (
      <Button
        title={label}
        picture="clock"
        small
        accessibilityLabel={label}
        onPress={() => onChange(nextWholeHour())}
      />
    );
  }
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const value = new Date();
  value.setHours(hours, minutes, 0, 0);
  return (
    <View style={styles.field}>
      <Picture picture="clock" size={sizes.icon.button} colour={colours.label} />
      <DateTimePicker
        value={value}
        mode="time"
        display="compact"
        accessibilityLabel={label}
        accentColor={colours.blue}
        themeVariant="light"
        onValueChange={(_, picked) =>
          onChange(
            `${String(picked.getHours()).padStart(2, "0")}:${String(picked.getMinutes()).padStart(2, "0")}`,
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
});
