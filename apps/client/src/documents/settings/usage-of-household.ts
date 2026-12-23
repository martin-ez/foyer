import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { usageFrom } from "./usage-answer";
import { UsageReading } from "./usage-reading";

/** How much of the free plan is used, as far as this device knows. */
export const usageReading = new UsageReading(async () => {
  const transport = createConnectTransport({ baseUrl: window.location.origin });
  return usageFrom(await createClient(UsageService, transport).getUsage({}));
});
