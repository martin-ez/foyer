import { createClient } from "@connectrpc/connect";
import { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { backendTransport } from "../backend";
import { usageFrom } from "./usage-answer";
import { UsageReading } from "./usage-reading";

/** How much of the free plan is used, as far as this device knows. */
export const usageReading = new UsageReading(async () => {
  return usageFrom(await createClient(UsageService, backendTransport()).getUsage({}));
});
