import type { MessageInitShape } from "@bufbuild/protobuf";
import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  GetUsageResponseSchema,
  type UsageSchema,
} from "@foyer/shared/gen/foyer/usage/v1/usage_pb";
import { describe, expect, it } from "vitest";
import { describeUsage } from "../src/usage/describe-usage";

type Counted = MessageInitShape<typeof UsageSchema>;

const readAt = new Date(2026, 11, 8, 17, 30).getTime();
const resetsAt = new Date(2026, 11, 9, 1, 0).getTime();

function answer(fields: {
  requests?: Counted;
  realtimeUpdates?: Counted;
  storage?: Counted;
  saves?: Counted;
  reads?: Counted;
}) {
  return create(GetUsageResponseSchema, {
    ...fields,
    readAt: timestampFromMs(readAt),
    resetsAt: timestampFromMs(resetsAt),
  });
}

const everything = answer({
  requests: { used: 4500n, fromPreview: 500n, limit: 100_000n },
  realtimeUpdates: { used: 2n, limit: 33_333n },
  storage: { used: 401_408n, fromPreview: 49_152n, limit: 5_000_000_000n },
  saves: { used: 3900n, fromPreview: 900n, limit: 100_000n },
  reads: { used: 27_000n, limit: 5_000_000n },
});

describe("describeUsage", () => {
  it("says each number against its limit, today's for the daily limits and storage in total", () => {
    const { numbers } = describeUsage(everything, "en-US");

    expect(numbers.map(({ label, amount }) => [label, amount])).toEqual([
      ["Requests", "4,500 of 100,000 today"],
      ["Real-time updates", "2 of 33,333 today"],
      ["Storage", "401 KB of 5 GB stored"],
      ["Saves", "3,900 of 100,000 today"],
      ["Reads", "27,000 of 5,000,000 today"],
    ]);
  });

  it("says the preview's part apart, and nothing for a number the preview didn't add to", () => {
    const { numbers } = describeUsage(everything, "en-US");

    expect(numbers.map(({ fromPreview }) => fromPreview)).toEqual([
      "500 from the preview",
      null,
      "49 KB from the preview",
      "900 from the preview",
      null,
    ]);
  });

  it("gives the share of each limit used, and whether it's reached", () => {
    const usage = answer({
      requests: { used: 100_000n, limit: 100_000n },
      realtimeUpdates: { used: 40_000n, limit: 33_333n },
      saves: { used: 25_000n, limit: 100_000n },
    });

    const { numbers } = describeUsage(usage, "en-US");

    expect(numbers.map(({ share, atLimit }) => ({ share, atLimit }))).toEqual([
      { share: 1, atLimit: true },
      { share: 1, atLimit: true },
      { share: 0.25, atLimit: false },
    ]);
  });

  it("writes storage in the units of its limit", () => {
    const stored = (used: bigint) =>
      describeUsage(answer({ storage: { used, limit: 5_000_000_000n } }), "en-US").numbers[0]
        ?.amount;

    expect(stored(512n)).toBe("512 bytes of 5 GB stored");
    expect(stored(1_500_000n)).toBe("1.5 MB of 5 GB stored");
    expect(stored(2_340_000_000n)).toBe("2.3 GB of 5 GB stored");
  });

  it("names the numbers the backend couldn't read", () => {
    const local = answer({ realtimeUpdates: { used: 0n, limit: 33_333n } });

    expect(describeUsage(local, "en-US").missing).toBe(
      "The numbers for requests, storage, saves and reads aren't available here.",
    );
    expect(describeUsage(everything, "en-US").missing).toBeNull();
    expect(describeUsage(answer({ ...everything, reads: undefined }), "en-US").missing).toBe(
      "The numbers for reads aren't available here.",
    );
  });

  it("says when the numbers were read and today's limits start again, in the device's time", () => {
    expect(describeUsage(everything, "en-US").when).toBe(
      "Read at 5:30 PM, a few minutes behind. Today's limits start again at 1:00 AM.",
    );
  });
});
