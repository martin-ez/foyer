import type { ServiceImpl } from "@connectrpc/connect";
import { appName } from "@foyer/shared";
import type { StatusService } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { householdOfCall } from "./signed-in";

/** Reports the app's name once the household's storage answers. */
export const statusService: ServiceImpl<typeof StatusService> = {
  async getStatus(_, context) {
    const storage = await householdOfCall(context).ping();
    return { app: appName, storage };
  },
};
