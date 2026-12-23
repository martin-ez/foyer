import type { Hue, Pen } from "../design/colours";
import type { ItemIcon } from "../design/icons";

/** The space a made-up item is in, or the Inbox. */
export type Space = { id: string; name: string; hue: Hue; mine?: boolean };

/** An item of the made-up household. `day` is a day of December 2026. */
export type Item = {
  id: string;
  name: string;
  in: string;
  task?: boolean;
  day?: number;
  time?: string;
  repeats?: string;
  icon?: ItemIcon;
  amount?: string;
  /** Where its row says more about when it is, such as "every month". */
  note?: string;
};

/** A line of longer text, where `[a name](an id)` is a link to that page. */
export type Line =
  | { kind: "text" | "heading" | "smallHeading"; words: string }
  | { kind: "item" | "link"; id: string };

/** The day it always is in the made-up household: Monday 21 December 2026. */
export const today = 21;

export const spaces: Space[] = [
  { id: "budget", name: "Budget", hue: "ochre" },
  { id: "home", name: "Home", hue: "terracotta" },
  { id: "xmas", name: "Christmas", hue: "berry" },
  { id: "garden", name: "Garden", hue: "sage" },
  { id: "kyoto", name: "Kyoto trip", hue: "teal", mine: true },
];

export const inbox: Space = { id: "inbox", name: "Inbox", hue: "inbox" };

export const items: Item[] = [
  { id: "library-books", name: "Take back the library books", in: "home", task: true, day: 19 },
  {
    id: "boiler",
    name: "Boiler service",
    in: "home",
    day: 21,
    time: "10:00",
    repeats: "every year",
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
    repeats: "every Monday",
  },
  { id: "plumber", name: "Pay the plumber", in: "home", task: true, day: 21 },
  { id: "cat-sitter", name: "Book the cat sitter", in: "kyoto", task: true, day: 21 },
  {
    id: "electricity",
    name: "Electricity",
    in: "budget",
    task: true,
    day: 21,
    repeats: "every month",
    amount: "$120",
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
  { id: "try", name: "Things to try", in: "home" },
  { id: "cards", name: "Post the last cards", in: "xmas", task: true, day: 18 },
  { id: "eve", name: "Christmas Eve dinner", in: "xmas", day: 24, time: "19:00" },
  { id: "menu", name: "Dinner menu", in: "xmas" },
  { id: "walk", name: "Walk with Marta", in: "xmas", day: 26, time: "11:00" },
  { id: "roast", name: "Roast goose", in: "xmas" },
  { id: "stuffing", name: "Apple and sage stuffing", in: "xmas", icon: "chefHat" },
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
];

const text = (words: string): Line => ({ kind: "text", words });
const heading = (words: string): Line => ({ kind: "heading", words });
const smallHeading = (words: string): Line => ({ kind: "smallHeading", words });
const item = (id: string): Line => ({ kind: "item", id });

/** What's on each page, by its id. A page that isn't here is empty. */
export const contents: Record<string, Line[]> = {
  home: [
    text("Everything that keeps the house running. Keys and codes are in [House manual](manual)."),
    heading("This week"),
    ...["library-books", "boiler", "bins", "plumber", "insurance"].map(item),
    heading("Sometime"),
    ...["shelf", "manual", "try"].map(item),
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
  budget: [heading("Due"), item("electricity")],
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
    text("Smoked trout, rye bread and pickles."),
    heading("Main"),
    text("Goose, red cabbage and potatoes. [Order the goose](goose) is the one thing left."),
    heading("Pudding"),
    text("Marta brings the trifle."),
  ],
  roast: [
    text("Out of the fridge by noon. Four hours, slowly, and save the fat for the potatoes."),
    item("stuffing"),
  ],
  stuffing: [text("Marta’s recipe, enough for six. Make it the night before."), item("shopping")],
  shopping: ["sage", "onions", "apples"].map(item),
};

/** The items on Today, in order. */
export const onToday = [
  "library-books",
  "boiler",
  "carols",
  "goose",
  "presents",
  "bins",
  "plumber",
  "cat-sitter",
  "electricity",
  "insurance",
];

/** Who ticked what's already done. */
export const doneAlready: Record<string, Pen> = {
  bins: "blue",
  tin: "blue",
  scarf: "orange",
  cupboard: "orange",
  cards: "green",
  flights: "blue",
};

/** What was opened lately, which search shows first. */
export const openedLately = ["menu", "beds", "home", "eve", "manual"];
