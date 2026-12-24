import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it, vi } from "vitest";
import { Connecting, type ConnectingCalls } from "../../src/documents/connect/connecting";

const asking = { name: "Sam’s laptop", code: "KTRW-PLXN" };

function connecting(calls: Partial<ConnectingCalls> = {}) {
  const usual = { lookUp: async () => asking, approve: async () => {}, decline: async () => {} };
  const all = { lookUp: vi.fn(calls.lookUp ?? usual.lookUp), approve: usual.approve };
  const signedOut = vi.fn();
  const made = new Connecting({ ...usual, ...calls, lookUp: all.lookUp }, signedOut);
  return { made, lookUp: all.lookUp, signedOut };
}

const failing = (code: Code) => async () => {
  throw new ConnectError("No", code);
};
const asked = { is: "asked", ...asking, problem: null };
const ended = { is: "typing", problem: expect.stringContaining("doesn’t work any more") };
const unreachable = expect.stringContaining("couldn’t be reached");

describe("connecting an app", () => {
  it("has someone type the code when the address has none", async () => {
    const { made, lookUp } = connecting();
    await made.open("");
    expect(made.step.get()).toEqual({ is: "typing", problem: null });
    expect(lookUp).not.toHaveBeenCalled();
  });

  it("asks at once about the code in the address", async () => {
    const { made } = connecting();
    const opening = made.open("KTRW-PLXN");
    expect(made.step.get()).toEqual({ is: "looking" });
    await opening;
    expect(made.step.get()).toEqual(asked);
  });

  it.each(["ktrw plxn", "KTRWPLXN", " KTRW-PLXN "])("finds %j", async (typed) => {
    const { made, lookUp } = connecting();
    await made.lookUp(typed);
    expect(lookUp).toHaveBeenCalledWith("KTRW-PLXN");
    expect(made.step.get()).toEqual(asked);
  });

  it("says that a code doesn't work when it can't be one, without asking the household", async () => {
    const { made, lookUp } = connecting();
    await made.lookUp("KTRW");
    expect(made.step.get()).toEqual(ended);
    expect(lookUp).not.toHaveBeenCalled();
  });

  it("says that a code doesn't work any more, typed or in the address", async () => {
    const { made } = connecting({ lookUp: failing(Code.NotFound) });
    await made.lookUp("KTRW-PLXN");
    expect(made.step.get()).toEqual(ended);
    await made.open("KTRW-PLXN");
    expect(made.step.get()).toEqual(ended);
  });

  it("connects the app once someone says yes, in their time zone", async () => {
    const approve = vi.fn(async () => {});
    const { made } = connecting({ approve });
    await made.lookUp("ktrw-plxn");
    await made.approve("Europe/Madrid");
    expect(approve).toHaveBeenCalledWith("KTRW-PLXN", "Europe/Madrid");
    expect(made.step.get()).toEqual({ is: "connected", name: "Sam’s laptop" });
  });

  it("turns the app down once someone says no", async () => {
    const decline = vi.fn(async () => {});
    const { made } = connecting({ decline });
    await made.lookUp("KTRW-PLXN");
    await made.decline();
    expect(decline).toHaveBeenCalledWith("KTRW-PLXN");
    expect(made.step.get()).toEqual({ is: "declined", name: "Sam’s laptop" });
  });

  it.each([
    ["yes", (made: Connecting) => made.approve("UTC")],
    ["no", (made: Connecting) => made.decline()],
  ])("never says it worked when the code ended before someone said %s", async (_, answer) => {
    const over = failing(Code.NotFound);
    const { made } = connecting({ approve: over, decline: over });
    await made.lookUp("KTRW-PLXN");
    await answer(made);
    expect(made.step.get()).toEqual(ended);
  });

  it("says when the household can't be reached, and goes on from there", async () => {
    const approve = vi.fn<ConnectingCalls["approve"]>(async () => {});
    approve.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { made, lookUp } = connecting({ approve });
    lookUp.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await made.open("KTRW-PLXN");
    expect(made.step.get()).toEqual({ is: "typing", problem: unreachable });
    await made.lookUp("KTRW-PLXN");
    await made.approve("UTC");
    expect(made.step.get()).toEqual({ ...asked, problem: unreachable });
    await made.approve("UTC");
    expect(made.step.get()).toMatchObject({ is: "connected" });
  });

  it("has someone sign in again when they no longer are", async () => {
    const { made, signedOut } = connecting({ lookUp: failing(Code.Unauthenticated) });
    await made.open("KTRW-PLXN");
    expect(signedOut).toHaveBeenCalledOnce();
  });

  it("answers once, however many times someone presses", async () => {
    const approve = vi.fn(async () => {});
    const decline = vi.fn(async () => {});
    const { made } = connecting({ approve, decline });
    await made.lookUp("KTRW-PLXN");
    await Promise.all([made.approve("UTC"), made.approve("UTC"), made.decline()]);
    await made.approve("UTC");
    expect(approve).toHaveBeenCalledOnce();
    expect(decline).not.toHaveBeenCalled();
    expect(made.step.get()).toMatchObject({ is: "connected" });
  });
});
