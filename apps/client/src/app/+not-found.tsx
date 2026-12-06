import { Redirect } from "expo-router";

/** Opens Today in place of an address that shows nothing, such as one an older version had. */
export default function NotFound() {
  return <Redirect href="/" />;
}
