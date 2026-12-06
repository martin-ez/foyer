import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useHousehold } from "../../shell/household";
import { InboxKeptOpen } from "../../spaces/space-screen";

export default function Inbox() {
  const { state } = useHousehold();
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  return <InboxKeptOpen inboxId={inbox?.id} />;
}
