import { create, toJson } from "@bufbuild/protobuf";
import { GetStatusResponseSchema, UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { vi } from "vitest";
import type { App } from "../../src/switch/kept-usual-app";

class PretendElement {
  isContentEditable = false;
  constructor(readonly isField: boolean) {}
  matches = () => this.isField;
  blur = () => {};
}

/** A browser's tab at Foyer's address, with a household that uses one app or the other, or can't be
 *  reached while `household` is null. */
export class PretendTab {
  household: App | null = "todays";
  /** What the tab did to open another app, in order. */
  readonly left: string[] = [];
  readonly #kept = new Map<string, string>();
  readonly #page = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    activeElement: new PretendElement(false),
  });

  constructor({ keepsNothing = false } = {}) {
    const refuse = () => {
      throw new DOMException("The browser keeps nothing", "SecurityError");
    };
    vi.stubGlobal("localStorage", {
      getItem: keepsNothing ? refuse : (key: string) => this.#kept.get(key) ?? null,
      setItem: keepsNothing ? refuse : (key: string, value: string) => this.#kept.set(key, value),
    });
    vi.stubGlobal("window", {
      location: {
        origin: "https://foyer.example",
        reload: () => this.left.push("reloaded"),
        replace: (address: string) => this.left.push(address),
      },
    });
    vi.stubGlobal("document", this.#page);
    vi.stubGlobal("HTMLElement", PretendElement);
    vi.stubGlobal("fetch", async () => this.#answer());
  }

  /** Comes back into sight, after another tab or app was in front. */
  comeBack() {
    this.#page.dispatchEvent(new Event("visibilitychange"));
  }

  startTyping() {
    this.#page.activeElement = new PretendElement(true);
  }

  stopTyping() {
    this.#page.activeElement = new PretendElement(false);
    this.#page.dispatchEvent(new Event("focusout"));
  }

  #answer(): Response {
    if (this.household === null) throw new TypeError("Failed to fetch");
    const usualApp = this.household === "new" ? UsualApp.NEW : UsualApp.TODAYS;
    return Response.json(
      toJson(GetStatusResponseSchema, create(GetStatusResponseSchema, { usualApp })),
    );
  }
}
