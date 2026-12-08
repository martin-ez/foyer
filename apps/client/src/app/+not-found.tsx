import { Redirect } from "expo-router";

/** Opens the Calendar on today in place of an address that shows nothing, such as Today's, which
 *  an older version had. */
export default function NotFound() {
  return <Redirect href="/" />;
}
