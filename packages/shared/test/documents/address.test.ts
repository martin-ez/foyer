import { describe, expect, it } from "vitest";
import { isNewAppAddress, newAppAddress } from "../../src/documents";

describe("isNewAppAddress", () => {
  it.each([newAppAddress, `${newAppAddress}/`, `${newAppAddress}/calendar`])(
    "takes %s as the new app's",
    (pathname) => {
      expect(isNewAppAddress(pathname)).toBe(true);
    },
  );

  it.each(["/", "/calendar", "/news", "/spaces/new"])("leaves %s to today's app", (pathname) => {
    expect(isNewAppAddress(pathname)).toBe(false);
  });
});
