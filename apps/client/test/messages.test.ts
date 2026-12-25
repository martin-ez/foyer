import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Messages, named, withCurlyApostrophes } from "../src/frame/messages";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Messages", () => {
  it("shows a message for five seconds", () => {
    const messages = new Messages();
    messages.say("It's in Home");
    vi.advanceTimersByTime(4900);
    expect(messages.shown.get()?.words).toBe("It's in Home");
    vi.advanceTimersByTime(200);
    expect(messages.shown.get()).toBeNull();
  });

  it("has screen readers alone say something for as long, in place of a message", () => {
    const messages = new Messages();
    messages.say("It's in Home");
    messages.speak("It moved up");
    expect(messages.shown.get()).toBeNull();
    expect(messages.spoken.get()?.words).toBe("It moved up");
    vi.advanceTimersByTime(4_999);
    expect(messages.spoken.get()?.words).toBe("It moved up");
    vi.advanceTimersByTime(1);
    expect(messages.spoken.get()).toBeNull();
  });

  it("says the same words again when they're spoken twice", () => {
    const messages = new Messages();
    messages.speak("It moved up");
    const first = messages.spoken.get();
    messages.speak("It moved up");
    expect(messages.spoken.get()?.id).not.toBe(first?.id);
  });

  it("shows a message in place of what's spoken", () => {
    const messages = new Messages();
    messages.speak("It moved up");
    messages.say("It's in Home");
    expect(messages.spoken.get()).toBeNull();
    expect(messages.shown.get()?.words).toBe("It's in Home");
  });

  it("shows a new message in place of the last, for as long as any", () => {
    const messages = new Messages();
    messages.say("One");
    vi.advanceTimersByTime(4000);
    messages.say("Two");
    vi.advanceTimersByTime(4000);
    expect(messages.shown.get()?.words).toBe("Two");
  });

  it("does what it offers once, under the name given or Undo", () => {
    const messages = new Messages();
    const undo = vi.fn();
    messages.say("It's in Home", undo);
    expect(messages.shown.get()?.offers).toMatchObject([{ title: "Undo" }]);
    messages.take();
    messages.take();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(messages.shown.get()).toBeNull();

    messages.say("Just this once", { title: "Move them all", go: undo });
    expect(messages.shown.get()?.offers).toMatchObject([{ title: "Move them all" }]);
  });

  it("does only the thing taken of several it offers", () => {
    const messages = new Messages();
    const [moveAll, undo] = [vi.fn(), vi.fn()];
    messages.say("Just this once", { title: "Move them all", go: moveAll }, undo);

    messages.take(messages.shown.get()?.offers[1]);

    expect(undo).toHaveBeenCalledTimes(1);
    expect(moveAll).not.toHaveBeenCalled();
    expect(messages.shown.get()).toBeNull();
  });

  it("can be taken away with what it offers", () => {
    const messages = new Messages();
    const undo = vi.fn();
    messages.say("It's in Home", undo);
    messages.drop();
    messages.take();

    expect(messages.shown.get()).toBeNull();
    expect(undo).not.toHaveBeenCalled();
  });

  it("goes away with what it's about, and stays with anything else", () => {
    const messages = new Messages();
    const [moved, deleted] = [{ id: 1 }, { id: 2 }];
    messages.sayAbout(moved, "It's in Home", () => {});
    messages.dropAbout(deleted);
    expect(messages.shown.get()?.words).toBe("It's in Home");
    messages.dropAbout(moved);
    expect(messages.shown.get()).toBeNull();

    messages.say("The link is copied");
    messages.dropAbout(moved);
    expect(messages.shown.get()?.words).toBe("The link is copied");
  });
});

describe("named", () => {
  it("quotes a name", () => {
    expect(named("Buy ribbon")).toBe("“Buy ribbon”");
  });

  it("cuts a long one", () => {
    expect(named("Ask the insurance company whether the leak is covered")).toBe(
      "“Ask the insurance compan…”",
    );
  });
});

describe("why the household refuses something", () => {
  it("has curly apostrophes, but for those in names", () => {
    expect(withCurlyApostrophes("A picture can't turn into an item.")).toBe(
      "A picture can’t turn into an item.",
    );
    expect(withCurlyApostrophes("“Leo's room”: it doesn't have its owner's colour.")).toBe(
      "“Leo's room”: it doesn’t have its owner’s colour.",
    );
  });
});
