import { createClient } from "@connectrpc/connect";
import { SearchService } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { backendTransport } from "../backend";
import type { FoundByMeaning } from "./searching";

const service = createClient(SearchService, backendTransport());

/** Has the household find what's close in meaning to what someone typed, best first. */
export async function findByMeaning(typed: string, signal: AbortSignal): Promise<FoundByMeaning[]> {
  const { results } = await service.search({ typed }, { signal });
  return results;
}
