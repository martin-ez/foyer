import { loadAsync } from "expo-font";
import { useEffect, useState } from "react";
import { families } from "./tokens";

const waitForFontsMilliseconds = 1500;

const fonts = [
  {
    fontFamily: families.gabarito,
    fontDefinitions: [
      { path: require("../../../assets/documents/Gabarito.woff2"), weight: "400 700" },
    ],
  },
  {
    fontFamily: families.shantell,
    fontDefinitions: [
      { path: require("../../../assets/documents/ShantellSans-Book.woff2"), weight: 450 },
    ],
  },
];

let loading: Promise<void> | null = null;
let ready = false;

/** Starts loading the fonts, so they can be ready by the first view. */
export function loadFonts(): Promise<void> {
  loading ??= loadAsync(fonts)
    .catch(() => {})
    .then(() => {
      ready = true;
    });
  return loading;
}

/** Whether views can be shown: the fonts have loaded, or have taken so long that the device's own
 *  stand in until they do. */
export function useFontsReady(): boolean {
  const [shown, setShown] = useState(ready);
  useEffect(() => {
    if (shown) return;
    const show = () => setShown(true);
    loadFonts().then(show);
    const waited = setTimeout(show, waitForFontsMilliseconds);
    return () => clearTimeout(waited);
  }, [shown]);
  return shown;
}
