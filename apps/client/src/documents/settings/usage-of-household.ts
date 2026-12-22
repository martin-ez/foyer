import { UsageReading } from "./usage-reading";

/** How much of the free plan is used, as far as this device knows. */
export const usageReading = new UsageReading(() => Promise.reject(new Error("Not built yet")));
