import type { ServiceImpl } from "@connectrpc/connect";
import { appName } from "@foyer/shared";
import { type StatusService, UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { householdOfCall } from "./signed-in";

/** Reports the app's name once the household's storage answers, and that the app built around
 *  documents opens at Foyer's usual address, which a browser that still keeps the paper app asks. */
export const statusService: ServiceImpl<typeof StatusService> = {
  async getStatus(_, context) {
    const storage = await householdOfCall(context).ping();
    return { app: appName, storage, usualApp: UsualApp.NEW };
  },
};
