import { afterEach, describe, expect, it, vi } from "vitest";
import { question } from "../../src/documents/frame/questions";
import { Leaving } from "../../src/documents/leaving";
import { askToSignOut } from "../../src/documents/settings/sign-out";

afterEach(() => {
  question.set(null);
});

describe("askToSignOut", () => {
  it("signs out at once when nothing waits to be sent", () => {
    const signOut = vi.fn();
    askToSignOut(0, signOut);
    expect(signOut).toHaveBeenCalledOnce();
    expect(question.get()).toBeNull();
  });

  it("asks first when changes would be lost, and signs out only once told to", () => {
    const signOut = vi.fn();
    askToSignOut(2, signOut);
    expect(signOut).not.toHaveBeenCalled();
    expect(question.get()?.words).toBe("2 changes aren’t sent yet. Signing out loses them.");

    question.get()?.go.onPress();

    expect(signOut).toHaveBeenCalledOnce();
  });
});

describe("Leaving", () => {
  const device = (kept = false) => {
    let leaving = kept;
    return {
      read: () => leaving,
      write: (value: boolean) => {
        leaving = value;
      },
    };
  };

  it("ends the session on the backend once, and has nothing left to do", async () => {
    const backend = { signOut: vi.fn(async () => ({})) };
    const leaving = new Leaving(backend, device());
    leaving.start();

    expect(await Promise.all([leaving.finish(), leaving.finish()])).toEqual([true, true]);
    expect(await leaving.finish()).toBe(true);

    expect(backend.signOut).toHaveBeenCalledOnce();
    expect(leaving.isUnfinished).toBe(false);
  });

  it("ends it the next time the app opens when the backend couldn't be reached", async () => {
    const kept = device();
    const away = { signOut: vi.fn(() => Promise.reject(new Error("Offline"))) };
    const before = new Leaving(away, kept);
    before.start();
    expect(await before.finish()).toBe(false);

    const backend = { signOut: vi.fn(async () => ({})) };
    const after = new Leaving(backend, kept);
    expect(after.isUnfinished).toBe(true);
    await after.finish();

    expect(backend.signOut).toHaveBeenCalledOnce();
    expect(after.isUnfinished).toBe(false);
  });

  it("remembers it while the app is open on a browser that keeps nothing", () => {
    const leaving = new Leaving(
      { signOut: async () => ({}) },
      { read: () => false, write: () => {} },
    );
    leaving.start();
    expect(leaving.isUnfinished).toBe(true);
  });

  it("never ends the session of someone who signed in again", async () => {
    const backend = { signOut: vi.fn(async () => ({})) };
    const leaving = new Leaving(backend, device(true));
    leaving.drop();
    await leaving.finish();
    expect(backend.signOut).not.toHaveBeenCalled();
  });
});
