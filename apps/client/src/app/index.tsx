import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import {
  addressBeforeConnecting,
  forgetAddressBeforeConnecting,
} from "../calendar/address-before-connecting";
import { homeAddress } from "../shell/home-address";

/** Opens the Calendar on today, or the view the web app left from to connect Google Calendar when
 *  it comes back from Google. The web app opens that view before the router starts, so this only
 *  redirects on the iPad and for addresses the app sends here. */
export default function Home() {
  const params = useLocalSearchParams();
  useEffect(forgetAddressBeforeConnecting, []);
  return <Redirect href={homeAddress(params, addressBeforeConnecting())} />;
}
