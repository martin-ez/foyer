import { describe, expect, it } from "vitest";
import { signInProblem } from "../../src/documents/sign-in-problem";

describe("signInProblem", () => {
  it("tells an account outside the household to try another one", () => {
    expect(signInProblem("not-in-household")).toBe(
      "That Google account isn’t part of this household. Try another one.",
    );
  });

  it("asks to try again for anything else", () => {
    expect(signInProblem("failed")).toBe("Signing in didn’t work. Try again.");
  });
});
