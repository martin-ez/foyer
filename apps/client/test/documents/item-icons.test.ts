import { iconProblem } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";
import { iconsFor, suggestedIcons } from "../../src/documents/design/finding-icons";
import { iconGroups, itemIcons } from "../../src/documents/design/item-icons";

const everyName = Object.values(iconGroups).flatMap((icons) => Object.keys(icons));

describe("the icons people can pick", () => {
  it("still has every icon that people could pick before there were groups", () => {
    const before = [
      ...["utensils", "chef-hat", "cake", "wine", "coffee", "shopping-basket", "gift", "music"],
      ...["ticket", "film", "book-open", "camera", "plane", "train-front", "car", "bike", "map"],
      ...["tent", "sun", "snowflake", "tree-pine", "flower-2", "paw-print", "house", "wrench"],
      ...["key-round", "baby", "heart", "stethoscope", "graduation-cap", "dumbbell"],
      ...["piggy-bank", "lightbulb", "star"],
    ];
    expect(everyName).toEqual(expect.arrayContaining(before));
  });

  it("has each icon in one group, by a name an item can keep", () => {
    expect(new Set(everyName).size).toBe(everyName.length);
    expect(Object.keys(itemIcons)).toEqual(everyName);
    expect(everyName.map(iconProblem).filter(Boolean)).toEqual([]);
  });

  it("calls no two icons the same", () => {
    const says = Object.values(itemIcons).map((icon) => icon.says);
    expect(new Set(says).size).toBe(says.length);
  });
});

describe("finding icons by what someone types", () => {
  it("finds an icon by its name and by everyday words for it", () => {
    expect(iconsFor("bin")[0]).toBe("trash");
    expect(iconsFor("dentist")).toEqual(["toothbrush"]);
    expect(iconsFor("birthday")).toEqual(expect.arrayContaining(["cake", "gift", "balloon"]));
  });

  it("finds them from the start of a word, those named so first", () => {
    const found = iconsFor("ca");
    const isNamedSo = found.map((icon) => /\bca/i.test(itemIcons[icon].says));
    expect(isNamedSo).toContain(false);
    expect(isNamedSo.lastIndexOf(true)).toBeLessThan(isNamedSo.indexOf(false));
    expect(found).toContain("tent");
  });

  it("takes capitals, accents and spaces around for nothing", () => {
    expect(iconsFor("  CAFÉ ")).toEqual(iconsFor("cafe"));
    expect(iconsFor("cafe")).toEqual(["coffee"]);
  });

  it("wants every word", () => {
    expect(iconsFor("ice cream")).toEqual(["ice-cream-cone"]);
    expect(iconsFor("ice zzz")).toEqual([]);
  });

  it("finds the same in the plural", () => {
    expect(iconsFor("bill")).toEqual(expect.arrayContaining(["plug", "droplets", "receipt"]));
    expect(iconsFor("bills")).toEqual(iconsFor("bill"));
  });

  it("finds nothing for nothing", () => {
    expect(iconsFor(" ")).toEqual([]);
    expect(iconsFor("?!")).toEqual([]);
  });
});

describe("suggesting icons for a title", () => {
  it.each([
    ["Garden", "flower-2"],
    ["Groceries", "shopping-basket"],
    ["Recipes", "chef-hat"],
    ["Dentist for Leo", "toothbrush"],
    ["Washing machine", "washing-machine"],
    ["Wi-Fi password", "wifi"],
  ])("suggests for “%s” one that suits it", (title, icon) => {
    expect(suggestedIcons(title)).toContain(icon);
  });

  it("goes by the first thing a long sentence is about", () => {
    const title =
      "Ask the insurance company whether the leak under the kitchen sink is covered, and send photos";
    expect(suggestedIcons(title)).toEqual(["umbrella", "shield"]);
  });

  it("adds what the next word is about when it's close behind", () => {
    expect(suggestedIcons("Christmas Eve dinner")).toEqual(
      expect.arrayContaining(["tree-pine", "utensils"]),
    );
  });

  it("puts first what suits both words", () => {
    expect(suggestedIcons("Passport renewal")[0]).toBe("id-card");
  });

  it("goes by a word that asks for something only when nothing else is known", () => {
    expect(suggestedIcons("Book the flights")[0]).toBe("plane");
    expect(suggestedIcons("Measure")).toEqual(["ruler"]);
  });

  it("knows a word in the plural and with an ’s", () => {
    expect(suggestedIcons("Puppies")).toEqual(suggestedIcons("Puppy"));
    expect(suggestedIcons("The dentist’s")).toEqual(suggestedIcons("Dentist"));
  });

  it("suggests at most five", () => {
    expect(suggestedIcons("Christmas holiday")).toHaveLength(5);
  });

  it("suggests nothing for a title it knows nothing of, or for none", () => {
    expect(suggestedIcons("Two onions")).toEqual([]);
    expect(suggestedIcons("")).toEqual([]);
  });
});
