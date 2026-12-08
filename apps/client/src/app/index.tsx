import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { addressBeforeConnecting, forgetAddressBeforeConnecting } from "../calendar/connect-google";

/** Opens the Calendar on today, or the view the web app left from to connect Google Calendar when
 *  it comes back from Google, keeping what both addresses say, such as the Calendar's week or why
 *  connecting didn't work. */
export default function Home() {
  const params = useLocalSearchParams();
  const [pathname = "/calendar", query] = addressBeforeConnecting()?.split("?") ?? [];
  useEffect(forgetAddressBeforeConnecting, []);
  const kept = Object.fromEntries(new URLSearchParams(query));
  return <Redirect href={{ pathname, params: { ...kept, ...params } }} />;
}
