import { timestampMs } from "@bufbuild/protobuf/wkt";
import { createClient } from "@connectrpc/connect";
import { CaptureService } from "@foyer/shared/gen/foyer/capture/v1/capture_pb";
import { backendTransport, backendUrl } from "../backend";
import type { ShortcutKeyCalls } from "./shortcut-key";

const service = createClient(CaptureService, backendTransport());

/** The address a Shortcut sends its tasks to. */
export const shortcutAddress = `${backendUrl()}/${CaptureService.typeName}/${CaptureService.method.capture.name}`;

/** Asks the household about the key of whoever is signed in. */
export const shortcutKeyCalls: ShortcutKeyCalls = {
  read: async () => {
    const { exists, createdAt, lastUsedAt } = await service.getKey({});
    if (!exists || !createdAt) return null;
    return {
      madeAt: timestampMs(createdAt),
      lastUsedAt: lastUsedAt ? timestampMs(lastUsedAt) : null,
    };
  },
  make: async () => (await service.makeKey({})).key,
  remove: async () => {
    await service.removeKey({});
  },
};
