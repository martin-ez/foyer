import { useLocalSearchParams } from "expo-router";
import { SpacesKeptOpen } from "../../../spaces/space-screen";

export default function Space() {
  const { spaceId } = useLocalSearchParams<{ spaceId: string }>();
  return <SpacesKeptOpen spaceId={spaceId} />;
}
