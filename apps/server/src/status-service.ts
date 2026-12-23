import type { ServiceImpl } from "@connectrpc/connect";
import { appName } from "@foyer/shared";
import { type StatusService, UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { householdOfCall } from "./signed-in";

/** Reports the app's name once the household's storage answers, and which app opens at Foyer's
 *  usual address. */
export const statusService: ServiceImpl<typeof StatusService> = {
  async getStatus(_, context) {
    const { storage, hasSwitched } = await householdOfCall(context).status();
    return { app: appName, storage, usualApp: hasSwitched ? UsualApp.NEW : UsualApp.TODAYS };
  },
};
