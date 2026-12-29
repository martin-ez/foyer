import type { SeriesRule } from "@foyer/shared";
import type { Hue } from "../design/colours";
import type { ItemIcon } from "../design/item-icons";

/** A made-up space. `mine` says nobody else sees it. */
export type Space = { id: string; name: string; hue: Hue; icon: ItemIcon; mine?: boolean };

/** A made-up item. `day` is a day of December 2026, on whose 21st the pages are written, and
 *  `lasts` how long it takes, in minutes. One that takes several days lasts until its `lastDay`, and
 *  ends then at `ends`. */
export type Item = {
  id: string;
  name: string;
  in: string;
  task?: boolean;
  day?: number;
  time?: string;
  lasts?: number;
  lastDay?: number;
  ends?: string;
  repeats?: SeriesRule["frequency"];
  icon?: ItemIcon;
};

/** A line of longer text, where `[a name](an id)` is a link to that page. */
export type Line =
  | { kind: "text" | "heading" | "smallHeading" | "bullet" | "number"; words: string }
  | { kind: "item" | "link"; id: string };

/** The day of December 2026 it is on the made-up pages. */
export const today = 21;

export const spaces: Space[] = [
  { id: "home", name: "Home", hue: "terracotta", icon: "house" },
  { id: "xmas", name: "Christmas", hue: "berry", icon: "tree-pine" },
  { id: "garden", name: "Garden", hue: "sage", icon: "flower-2" },
  { id: "kyoto", name: "Kyoto trip", hue: "teal", icon: "plane", mine: true },
];

export const items: Item[] = [
  { id: "library-books", name: "Take back the library books", in: "home", task: true, day: 19 },
  {
    id: "boiler",
    name: "Boiler service",
    in: "home",
    day: 21,
    time: "10:00",
    repeats: "yearly",
    icon: "wrench",
  },
  { id: "carols", name: "Carol rehearsal", in: "xmas", day: 21, time: "18:30", icon: "music" },
  { id: "goose", name: "Order the goose", in: "xmas", task: true, day: 21 },
  { id: "presents", name: "Wrap the small presents", in: "xmas", task: true, day: 21 },
  {
    id: "bins",
    name: "Take the bins out",
    in: "home",
    task: true,
    day: 21,
    repeats: "weekly",
  },
  { id: "plumber", name: "Pay the plumber", in: "home", task: true, day: 21 },
  { id: "cat-sitter", name: "Book the cat sitter", in: "kyoto", task: true, day: 21 },
  {
    id: "electricity",
    name: "Electricity",
    in: "home",
    task: true,
    day: 21,
    repeats: "monthly",
  },
  {
    id: "insurance",
    name: "Ask the insurance company whether the leak under the kitchen sink is covered, and send them the photos and both quotes",
    in: "home",
    task: true,
    day: 21,
  },
  { id: "tin", name: "Measure the roasting tin", in: "xmas", task: true },
  { id: "fridge", name: "Clear a shelf in the fridge", in: "xmas", task: true },
  { id: "scarf", name: "Marta’s scarf", in: "xmas", task: true },
  { id: "records", name: "Grandpa’s records", in: "xmas", task: true },
  { id: "ribbon", name: "Buy more ribbon", in: "xmas", task: true },
  { id: "cupboard", name: "Clear the cupboard under the stairs", in: "home", task: true },
  { id: "radiator", name: "Ask about the noisy radiator", in: "home", task: true },
  { id: "shelf", name: "Put up the hallway shelf", in: "home", task: true },
  { id: "manual", name: "House manual", in: "home" },
  { id: "cards", name: "Post the last cards", in: "xmas", task: true, day: 18 },
  { id: "eve", name: "Christmas Eve dinner", in: "xmas", day: 24, time: "19:00", lasts: 150 },
  { id: "menu", name: "Dinner menu", in: "xmas" },
  { id: "walk", name: "Walk with Marta", in: "xmas", day: 26, time: "11:00" },
  { id: "roast", name: "Roast goose", in: "xmas" },
  { id: "stuffing", name: "Apple and sage stuffing", in: "xmas", icon: "chef-hat" },
  { id: "shopping", name: "What we still need", in: "xmas" },
  { id: "sage", name: "Sage", in: "xmas", task: true },
  { id: "onions", name: "Two onions", in: "xmas", task: true },
  { id: "apples", name: "Cooking apples", in: "xmas", task: true },
  { id: "pots", name: "Bring the lemon pots inside", in: "garden", task: true, day: 26 },
  { id: "seeds", name: "Order seeds for spring", in: "garden", task: true },
  { id: "beds", name: "Beds for next year", in: "garden" },
  { id: "flights", name: "Book the flights", in: "kyoto", task: true },
  { id: "ryokan", name: "Choose a ryokan", in: "kyoto", task: true },
  { id: "swimming", name: "Swimming lessons for spring", in: "inbox", task: true },
  { id: "jumper", name: "Return the blue jumper", in: "inbox", task: true },
  { id: "permit", name: "Ask about the parking permit", in: "inbox", task: true },
  { id: "lamp", name: "Lamp for the hallway", in: "inbox", task: true },
  { id: "tickets", name: "Print the train tickets", in: "inbox", task: true, day: 24 },
  { id: "unnamed", name: "", in: "inbox", task: true },
  { id: "school", name: "Meeting at the school", in: "home", day: 17, time: "09:00", lasts: 45 },
  {
    id: "swim",
    name: "Leo’s swimming",
    in: "home",
    day: 22,
    time: "17:00",
    repeats: "weekly",
  },
  {
    id: "parents",
    name: "Marta’s parents are staying",
    in: "home",
    day: 23,
    lastDay: 27,
    icon: "house",
  },
  { id: "sofa", name: "Sofa delivery", in: "home", day: 23, time: "15:30", lasts: 90 },
  { id: "haircut", name: "Haircut", in: "home", day: 23, time: "16:00" },
  { id: "birthday", name: "Grandpa’s birthday", in: "home", day: 27, icon: "cake" },
  {
    id: "cabin",
    name: "Cabin in the mountains",
    in: "home",
    day: 33,
    time: "09:00",
    lastDay: 36,
    ends: "18:00",
  },
  { id: "tuner", name: "Piano tuner", in: "home", day: 37, time: "10:00" },
];

const text = (words: string): Line => ({ kind: "text", words });
const heading = (words: string): Line => ({ kind: "heading", words });
const smallHeading = (words: string): Line => ({ kind: "smallHeading", words });
const bullet = (words: string): Line => ({ kind: "bullet", words });
const number = (words: string): Line => ({ kind: "number", words });
const item = (id: string): Line => ({ kind: "item", id });

/** What's on each page, by its id. A page that isn't here is empty. */
export const contents: Record<string, Line[]> = {
  home: [
    text("Everything that keeps the house running. Keys and codes are in [House manual](manual)."),
    heading("This week"),
    ...["library-books", "boiler", "bins", "plumber", "electricity", "insurance"].map(item),
    heading("Sometime"),
    ...["shelf", "manual"].map(item),
    heading("Visits and appointments"),
    ...["school", "swim", "parents", "sofa", "haircut", "birthday", "cabin", "tuner"].map(item),
  ],
  xmas: [
    text(
      "Six of us on Christmas Eve, at ours. Marta brings the dessert, so we only need the goose and the wine.",
    ),
    heading("Before the 24th"),
    item("goose"),
    text("The butcher closes at 14:00 on Wednesday."),
    ...["presents", "cards", "carols"].map(item),
    heading("The day itself"),
    ...["eve", "menu", "walk"].map(item),
  ],
  garden: [
    text("Nothing much until February, except the pots."),
    ...["pots", "seeds", "beds"].map(item),
  ],
  kyoto: [
    heading("To book"),
    ...["flights", "cat-sitter", "ryokan"].map(item),
    heading("Ideas"),
    text("Moss garden early in the morning, before the buses."),
  ],
  inbox: [
    ...["swimming", "jumper", "permit", "lamp"].map(item),
    text("Marta’s sister is allergic to nuts"),
    ...["tickets", "unnamed"].map(item),
  ],
  goose: [
    text(
      "For six people, about five kilos. Ask if they can leave the neck and giblets in for the gravy.",
    ),
    smallHeading("Before Wednesday"),
    ...["tin", "fridge"].map(item),
    text("If they have run out, the market on the square is open until 18:00."),
  ],
  presents: [
    text("Paper and tape are in the hall cupboard."),
    ...["scarf", "records", "ribbon"].map(item),
  ],
  boiler: [
    text("They need the meter number, which is in [House manual](manual)."),
    ...["cupboard", "radiator"].map(item),
  ],
  carols: [text("At the church hall. Bring the red folder.")],
  "cat-sitter": [text("Same person as last summer, if they are free from 3 to 14 April.")],
  bins: [text("The blue one goes out too, every other week.")],
  plumber: [text("He prefers cash.")],
  insurance: [text("The policy number is on the fridge.")],
  manual: [
    heading("Boiler"),
    text("In the cupboard under the stairs. Meter number 4471 0926."),
    heading("Water"),
    text("The stopcock is behind the washing machine."),
    heading("Bins"),
    text("Out on Sunday night or before seven on Monday."),
  ],
  eve: [text("Six of us. Ana lays the table, Leo does the music."), { kind: "link", id: "menu" }],
  menu: [
    item("roast"),
    heading("To start"),
    ...["Smoked trout", "Rye bread", "Pickles"].map(bullet),
    heading("Main"),
    text("Goose, red cabbage and potatoes. [Order the goose](goose) is the one thing left."),
    heading("Pudding"),
    text("Marta brings the trifle."),
  ],
  roast: [
    ...["Out of the fridge by noon.", "Four hours, slowly.", "Save the fat for the potatoes."].map(
      number,
    ),
    item("stuffing"),
  ],
  stuffing: [text("Marta’s recipe, enough for six. Make it the night before."), item("shopping")],
  shopping: ["sage", "onions", "apples"].map(item),
};

/** The items that are ticked already. */
export const done = ["bins", "tin", "scarf", "cupboard", "cards", "flights"];
