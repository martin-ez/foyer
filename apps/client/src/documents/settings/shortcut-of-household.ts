import { timestampMs } from "@bufbuild/protobuf/wkt";
import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { CaptureService } from "@foyer/shared/gen/foyer/capture/v1/capture_pb";
import type { ShortcutKeyCalls } from "./shortcut-key";

const { origin } = window.location;
const service = createClient(CaptureService, createConnectTransport({ baseUrl: origin }));

/** The address a Shortcut sends its tasks to. */
export const shortcutAddress = `${origin}/${CaptureService.typeName}/${CaptureService.method.capture.name}`;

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
