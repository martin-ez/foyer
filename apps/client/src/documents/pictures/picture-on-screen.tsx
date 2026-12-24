import { useEffect, useState } from "react";
import { Image, StyleSheet } from "react-native";
import { readSessionToken } from "../../session/session-token";
import { backendUrl } from "../backend";

/** A picture's file, from an address the household or this device gives, over the whole view around
 *  it. With `ahead`, it loads before it's on the screen. */
export function PictureOnScreen({
  address,
  dimmed,
  onFailed,
}: {
  address: string;
  ahead: boolean;
  /** Whether it's a little darker, as in the dark. */
  dimmed: boolean;
  onFailed: () => void;
}) {
  const isHouseholds = address.startsWith("/");
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (isHouseholds) readSessionToken().then(setToken, onFailed);
  }, [isHouseholds, onFailed]);
  if (isHouseholds && token === null) return null;
  const source = isHouseholds
    ? { uri: `${backendUrl()}${address}`, headers: { Authorization: `Bearer ${token}` } }
    : { uri: address };
  return (
    <Image
      source={source}
      accessible={false}
      resizeMode="cover"
      fadeDuration={0}
      onError={onFailed}
      style={[styles.fills, dimmed && styles.darker]}
    />
  );
}

const styles = StyleSheet.create({
  fills: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  darker: { filter: [{ brightness: 0.9 }] },
});
