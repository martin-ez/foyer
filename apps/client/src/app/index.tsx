import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { addressBeforeConnecting, forgetAddressBeforeConnecting } from "../calendar/connect-google";

/** Opens Today, or the view the web app left from to connect Google Calendar when it comes back
 *  from Google, keeping what the address says, such as why sign-in didn't work. */
export default function Home() {
  const params = useLocalSearchParams();
  const back = addressBeforeConnecting();
  useEffect(forgetAddressBeforeConnecting, []);
  return <Redirect href={{ pathname: back ?? "/today", params }} />;
}
