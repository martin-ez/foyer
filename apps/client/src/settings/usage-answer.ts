import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { GetUsageResponse, LimitUse } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import type { Limit, Usage } from "./usage";

/** The usage as Settings shows it, from the backend's answer. */
export function usageFrom(answer: GetUsageResponse): Usage {
  const { requests, liveUpdates, saves, reads, connections, storage, pictures } = answer;
  const { picturesRead, searchByMeaning, readAt, limitsLiftAt } = answer;
  if (!readAt || !limitsLiftAt) throw new Error("The usage came without its times.");
  const answered: Record<Limit, LimitUse | undefined> = {
    requests,
    liveUpdates,
    saves,
    reads,
    connections,
    picturesRead,
    searchByMeaning,
    storage,
    pictures,
  };
  const limits: Usage["limits"] = {};
  for (const [name, use] of Object.entries(answered) as [Limit, LimitUse | undefined][]) {
    if (use) limits[name] = { used: Number(use.used), limit: Number(use.limit) };
  }
  return { limits, readAt: timestampMs(readAt), liftAt: timestampMs(limitsLiftAt) };
}
