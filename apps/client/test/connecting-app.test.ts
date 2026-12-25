import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it, vi } from "vitest";
import { ConnectingApp, type ConnectingAppCalls } from "../src/connect/connecting-app";

const query = "response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Fclaude";
const app = {
  name: "Claude",
  publisher: "claude.ai",
  goesTo: "claude.ai",
  declineAddress: "https://claude.ai/callback?error=access_denied",
};
const yes = "https://claude.ai/callback?code=yes";
const asked = { is: "asked", app, problem: null };

function connecting(calls: Partial<ConnectingAppCalls> = {}) {
  const all = {
    lookUp: vi.fn(calls.lookUp ?? (async () => app)),
    approve: vi.fn(calls.approve ?? (async () => yes)),
  };
  const signedOut = vi.fn();
  const answerApp = vi.fn();
  return {
    made: new ConnectingApp(query, all, { signedOut, answerApp }),
    ...all,
    signedOut,
    answerApp,
  };
}

const failing = (code: Code) => async () => {
  throw new ConnectError("No", code);
};

describe("connecting an app that signs in by itself", () => {
  it("finds out who is asking before it asks whether to connect it", async () => {
    const { made, lookUp, answerApp } = connecting();
    const opening = made.open();
    expect(made.step.get()).toEqual({ is: "looking" });
    await opening;
    expect(lookUp).toHaveBeenCalledWith(query);
    expect(made.step.get()).toEqual(asked);
    expect(answerApp).not.toHaveBeenCalled();
  });

  it("gives the app its answer once someone says yes, in their time zone", async () => {
    const { made, approve, answerApp } = connecting();
    await made.open();
    await made.approve("Europe/Madrid");
    expect(approve).toHaveBeenCalledWith(query, "Europe/Madrid");
    expect(answerApp.mock.calls).toEqual([[yes]]);
    expect(made.step.get()).toEqual({ is: "approved", name: "Claude" });
  });

  it("tells the app when someone says no, and lets nothing in", async () => {
    const { made, approve, answerApp } = connecting();
    await made.open();
    made.decline();
    expect(approve).not.toHaveBeenCalled();
    expect(answerApp.mock.calls).toEqual([[app.declineAddress]]);
    expect(made.step.get()).toEqual({ is: "declined", name: "Claude" });
  });

  it("asks nothing about an app that can't connect, nor once it no longer can", async () => {
    const noApp = failing(Code.InvalidArgument);
    const never = connecting({ lookUp: noApp });
    await never.made.open();
    expect(never.made.step.get()).toEqual({ is: "unknown" });

    const noLonger = connecting({ approve: noApp });
    await noLonger.made.open();
    await noLonger.made.approve("UTC");
    expect(noLonger.made.step.get()).toEqual({ is: "unknown" });
    expect(noLonger.answerApp).not.toHaveBeenCalled();
  });

  it("says when the household can't be reached, and goes on from there", async () => {
    const { made, lookUp, approve, answerApp } = connecting();
    lookUp.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    approve.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await made.open();
    expect(made.step.get()).toEqual({ is: "unreachable" });
    await made.open();
    await made.approve("UTC");
    expect(made.step.get()).toEqual({
      ...asked,
      problem: expect.stringContaining("couldn’t be reached"),
    });
    expect(answerApp).not.toHaveBeenCalled();
    await made.approve("UTC");
    expect(answerApp).toHaveBeenCalledWith(yes);
  });

  it("has someone sign in again when they no longer are", async () => {
    const { made, signedOut } = connecting({ lookUp: failing(Code.Unauthenticated) });
    await made.open();
    expect(signedOut).toHaveBeenCalledOnce();
  });

  it("answers once, however many times someone presses", async () => {
    const { made, approve, answerApp } = connecting();
    await made.open();
    const first = made.approve("UTC");
    made.decline();
    await Promise.all([first, made.approve("UTC")]);
    made.decline();
    expect(approve).toHaveBeenCalledOnce();
    expect(answerApp.mock.calls).toEqual([[yes]]);
  });
});
