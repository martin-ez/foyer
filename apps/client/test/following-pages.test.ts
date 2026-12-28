import { newId } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { followPages } from "../src/household/follow-pages";
import { PretendDevice } from "./pretend-device";

let device: PretendDevice;
let stop: () => void;

beforeEach(async () => {
  device = await new PretendDevice("/").open();
  stop = followPages(device.household, device.places, device.opened);
});
afterEach(async () => {
  stop();
  await device.close();
});

const trail = () => device.places.place.get().trail.map(({ id }) => id);

describe("the page someone has open", () => {
  it("closes when it's of an item that isn't there", () => {
    device.places.open(newId(), "row");
    expect(trail()).toEqual(["today"]);
  });

  it.each(["yarn", "hand-me-downs", "connected-apps", "2026-12-21"])(
    "stays when it's one of Foyer's own, such as %s",
    (id) => {
      device.places.open(id, "row");
      expect(trail()).toEqual(["today", id]);
    },
  );
});
