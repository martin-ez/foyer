type Drawn = { says: string; words: string; outline: string };

/** The icons people can pick, from Lucide, whose licence is in `assets/documents/Lucide-LICENSE.txt`:
 *  what each is called, the everyday words that find it too, and its outline in a 24 by 24 square.
 *  Items keep an icon by its name here, so one never goes, or takes another name. */
export const iconGroups = {
  Home: {
    house: {
      says: "House",
      words: "home rent mortgage household moving landlord estate property attic loft basement",
      outline:
        "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    },
    building: {
      says: "Building",
      words: "flat apartment office landlord hotel block",
      outline:
        "M12 10h.01M12 14h.01M12 6h.01M16 10h.01M16 14h.01M16 6h.01M8 10h.01M8 14h.01M8 6h.01M9 22v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z",
    },
    "door-open": {
      says: "Door",
      words: "entrance open viewing guests",
      outline:
        "M10 21H2M10 3H7a2 2 0 0 0-2 2v16M14 12h.01M19 21V5a2 2 0 0 0-1.675-1.974l-6.163-1.013A1 1 0 0 0 10 3v18a1 1 0 0 0 1.124.992zM22 21h-3",
    },
    "key-round": {
      says: "Key",
      words: "rent moving landlord lock spare home",
      outline:
        "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4zM16 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0",
    },
    mailbox: {
      says: "Mailbox",
      words: "post mail letter letterbox cards",
      outline:
        "M22 17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.5C2 7 4 5 6.5 5H18c2.2 0 4 1.8 4 4zM15,9 18,9 18,11M6.5 5C9 5 11 7 11 9.5V17a2 2 0 0 1-2 2M6 10L7 10",
    },
    sofa: {
      says: "Sofa",
      words: "couch settee living room lounge furniture seat home",
      outline:
        "M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0zM4 18v2M20 18v2M12 4v9",
    },
    "rocking-chair": {
      says: "Rocking chair",
      words: "chair nursery porch",
      outline:
        "M0 0m15 13 3.708 7.416M3 19a15 15 0 0 0 18 0M0 0m3 2 3.21 9.633A2 2 0 0 0 8.109 13H18M0 0m9 13-3.708 7.416",
    },
    "bed-double": {
      says: "Bed",
      words: "bedroom hotel guest sleep mattress sheets room",
      outline:
        "M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M12 4v6M2 18h20",
    },
    "lamp-desk": {
      says: "Desk lamp",
      words: "lamp desk light study",
      outline:
        "M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414zM0 0m14.207 4.793-3.414 3.414M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM0 0m9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18",
    },
    lightbulb: {
      says: "Lightbulb",
      words: "idea light lighting electricity electric lamp bulb",
      outline:
        "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4",
    },
    wardrobe: {
      says: "Wardrobe",
      words: "clothes closet cupboard dressing furniture",
      outline: "M12 2v14M16 9h.01M20 16H4M20 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18M4 20h16M8 9h.01",
    },
    blinds: {
      says: "Blinds",
      words: "curtain window shade",
      outline: "M3 3h18M20 7H8M20 11H8M10 19h10M8 15h12M4 3v14M2 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    refrigerator: {
      says: "Fridge",
      words: "refrigerator freezer kitchen leftovers",
      outline:
        "M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM5 10h14M15 7v6",
    },
    microwave: {
      says: "Microwave",
      words: "oven cooker kitchen appliance",
      outline:
        "M4 4h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2zM7 8h6a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1zM18 8v7M6 19v2M18 19v2",
    },
    "washing-machine": {
      says: "Washing machine",
      words: "washing laundry washer clothes dryer appliance",
      outline:
        "M3 6h3M17 6h.01M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM7 13a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5",
    },
    bath: {
      says: "Bath",
      words: "bathroom tub bathtub renovation",
      outline:
        "M10 4 8 6M17 19v2M2 12h20M7 19v2M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
    },
    "shower-head": {
      says: "Shower",
      words: "bathroom renovation",
      outline:
        "M0 0m4 4 2.5 2.5M13.5 6.5a4.95 4.95 0 0 0-7 7M15 5 5 15M14 17v.01M10 16v.01M13 13v.01M16 10v.01M11 20v.01M17 14v.01M20 11v.01",
    },
    toilet: {
      says: "Toilet",
      words: "bathroom loo restroom plumbing",
      outline:
        "M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8",
    },
    "towel-rack": {
      says: "Towels",
      words: "towel bathroom linen",
      outline:
        "M22 7h-2M6.5 3h11A2.5 2.5 0 0 1 20 5.5V20a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V5.5a1 1 0 0 0-5 0V17a1 1 0 0 0 1 1h4M9 7H2",
    },
    heater: {
      says: "Heater",
      words: "heating radiator boiler central winter warm thermostat",
      outline:
        "M11 8c2-3-2-3 0-6M15.5 8c2-3-2-3 0-6M6 10h.01M6 14h.01M10 16v-4M14 16v-4M18 16v-4M20 6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3M5 20v2M19 20v2",
    },
    fan: {
      says: "Fan",
      words: "ventilation cooling air conditioning",
      outline:
        "M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618zM12 12v.01",
    },
    plug: {
      says: "Plug",
      words: "electricity electric electrician energy power socket charger bill",
      outline:
        "M12 22v-5M15 8V2M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1zM9 8V2",
    },
    fence: {
      says: "Fence",
      words: "gate yard neighbour neighbor",
      outline:
        "M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5ZM6 8h4M6 18h4M0 0m12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5ZM14 8h4M14 18h4M0 0m20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z",
    },
    balcony: {
      says: "Balcony",
      words: "terrace patio",
      outline:
        "M12 8v14M16 15v7M18 15V8A6 6 0 0 0 6 8h12M20 15v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5M3 15h18M6 8v7M8 15v7",
    },
  },
  "Chores and repairs": {
    broom: {
      says: "Broom",
      words: "clean cleaning cleaner sweep tidy chore housework spring",
      outline:
        "M13.5 10.5 22 2M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204zM0 0m5 18 2-2M0 0m7.699 10.7 5.602 5.601",
    },
    mop: {
      says: "Mop",
      words: "clean cleaning cleaner floor chore housework",
      outline:
        "M10 22c2.761 0 5-1.79 5-4-4.42 0-4.08-5-8.5-5a1 1 0 1 0 0 9za3 3 0 0 1-3-3M12.5 11.5 22 2M0 0m6.98 13.02 2.665-2.664a1.21 1.21 0 0 1 1.71 0l2.29 2.288a1.21 1.21 0 0 1 0 1.712l-2.088 2.087",
    },
    bubbles: {
      says: "Bubbles",
      words: "clean cleaning wash washing laundry dish soap",
      outline:
        "M7.001 15.085A1.5 1.5 0 0 1 9 16.5M15 8.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 16.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0M5 4.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
    },
    "spray-can": {
      says: "Spray",
      words: "clean cleaning polish",
      outline:
        "M0 0m12 19 8-3M14 6h-2M18 8.172V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.172M0 0m20 11-8 3M20 20a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3zM4 10h.01M4 2h.01M4 6h.01M8 4h.01M8 8h.01",
    },
    "robot-vacuum": {
      says: "Robot vacuum",
      words: "vacuum hoover clean cleaning floor",
      outline:
        "M11 17h2M12 12h.01M17 12a5 5 0 0 0-10 0M19 2v2.8M2 5h2.8M22 5h-2.8M5 2v2.8M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    },
    shirt: {
      says: "Shirt",
      words: "clothes clothing laundry iron ironing jumper uniform outfit wear fashion",
      outline:
        "M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23",
    },
    trash: {
      says: "Bin",
      words: "trash rubbish garbage waste litter",
      outline:
        "M10 11v6M14 11v6M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
    },
    recycle: {
      says: "Recycling",
      words: "recycle bins bottles waste compost",
      outline:
        "M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.79 1.79 0 0 1-.004-1.784L7.196 9.5M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.78 1.78 0 0 0 0-1.775l-1.226-2.12M0 0m14 16-3 3 3 3M8.293 13.596 7.196 9.5 3.1 10.598M0 0m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.78 1.78 0 0 1 1.546.888l3.943 6.843M0 0m13.378 9.633 4.096 1.098 1.097-4.096",
    },
    package: {
      says: "Parcel",
      words: "package delivery box moving return order storage shipping",
      outline:
        "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73zM12 22V12M3.29 7 12 12 20.71 7M0 0m7.5 4.27 9 5.15",
    },
    "shelving-unit": {
      says: "Shelves",
      words: "shelf shelving bookcase cupboard storage garage pantry",
      outline:
        "M12 12V9a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3M16 20v-3a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3M20 22V2M4 12h16M4 20h16M4 2v20M4 4h16",
    },
    wrench: {
      says: "Spanner",
      words: "wrench repair fix plumber plumbing boiler service maintenance workshop mechanic",
      outline:
        "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
    },
    hammer: {
      says: "Hammer",
      words: "repair fix diy build builder renovation workshop",
      outline:
        "M0 0m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9M0 0m18 15 4-4M0 0m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5",
    },
    screwdriver: {
      says: "Screwdriver",
      words: "repair fix diy assemble workshop",
      outline:
        "M17 7h2.75a1 1 0 0 0 .874-.515l1.25-2.253a1 1 0 0 0-.168-1.194l-.75-.747a1 1 0 0 0-1.041-.233l-2.4 1.318A1 1 0 0 0 17 4.25zl-5 5M9.648 11.351a1.2 1.2 0 0 1 1.703 0l1.295 1.297a1.2 1.2 0 0 1 0 1.704l-.312.312c-.264.264-.605.43-.94.595a2.5 2.5 0 0 0-1.135 1.136c-.166.335-.332.677-.597.94L5.623 21.38a2.1 2.1 0 0 1-3.462-2.312 2.1 2.1 0 0 1 .46-.688l4.04-4.042c.264-.265.607-.432.943-.597a2.5 2.5 0 0 0 1.136-1.137c.166-.337.333-.68.598-.945z",
    },
    drill: {
      says: "Drill",
      words: "diy shelf shelves workshop",
      outline:
        "M10 18a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3 1 1 0 0 1 1-1zM13 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1l-.81 3.242a1 1 0 0 1-.97.758H8M14 4h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-3M18 6h4M0 0m5 10-2 8M0 0m7 18 2-8",
    },
    toolbox: {
      says: "Toolbox",
      words: "tool repair fix diy workshop service maintenance handyman",
      outline:
        "M16 12v4M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M17 6a2 2 0 0 1 1.414.586l3 3A2 2 0 0 1 22 11v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 .586-1.414l3-3A2 2 0 0 1 7 6zM2 14h20M8 12v4",
    },
    "paint-roller": {
      says: "Paint roller",
      words: "paint painting painter decorate decorating decorator renovation wall",
      outline:
        "M4 2h12a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-2a2 2 0 0 1 2 -2zM10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 16h2a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z",
    },
    paintbrush: {
      says: "Paintbrush",
      words: "paint painting painter decorate decorating brush",
      outline:
        "M0 0m14.622 17.897-10.68-2.913M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0zM9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15",
    },
    ruler: {
      says: "Ruler",
      words: "measure measurements size dimensions",
      outline:
        "M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0ZM0 0m14.5 12.5 2-2M0 0m11.5 9.5 2-2M0 0m8.5 6.5 2-2M0 0m17.5 15.5 2-2",
    },
    scissors: {
      says: "Scissors",
      words: "haircut hair hairdresser barber cut craft salon",
      outline:
        "M3 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.12 8.12 12 12M20 4 8.12 15.88M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M14.8 14.8 20 20",
    },
    spool: {
      says: "Thread",
      words: "sewing sew knit knitting tailor scarf ribbon wool mending craft",
      outline:
        "M17 13.44 4.442 17.082A2 2 0 0 0 4.982 21H19a2 2 0 0 0 .558-3.921l-1.115-.32A2 2 0 0 1 17 14.837V7.66M0 0m7 10.56 12.558-3.642A2 2 0 0 0 19.018 3H5a2 2 0 0 0-.558 3.921l1.115.32A2 2 0 0 1 7 9.163v7.178",
    },
    faucet: {
      says: "Tap",
      words: "faucet plumber plumbing sink water leak kitchen bathroom renovation",
      outline:
        "M10.083 5.428 5.57 4.083a2 2 0 1 0 .001 3.834l4.512-1.345M12 8v3M0 0m13.917 5.428 4.511-1.345a2 2 0 1 1 0 3.834l-4.51-1.345M18 17v-4.006M22 11v8M22 12h-3a1 1 0 0 0-1 .994h-2.539a4 4 0 0 0-6.915-.012L7 13a5 5 0 0 0-5 5v1a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-1a1 1 0 0 1 .995-1l1.552.018a4 4 0 0 0 6.907 0L18 17a1 1 0 0 0 1 1h3M10 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    droplets: {
      says: "Droplets",
      words: "water leak damp plumber humidity bill",
      outline:
        "M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97",
    },
    flame: {
      says: "Flame",
      words: "gas fire heating boiler hot bill",
      outline:
        "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4",
    },
    "fire-extinguisher": {
      says: "Fire extinguisher",
      words: "fire safety alarm smoke",
      outline:
        "M15 6.5V3a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.5M9 18h8M18 3h-3M11 3a6 6 0 0 0-6 6v11M5 13h4M17 10a4 4 0 0 0-8 0v10a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2Z",
    },
    axe: {
      says: "Axe",
      words: "wood firewood chop logs",
      outline:
        "M0 0m14 12-8.381 8.38a1 1 0 0 1-3.001-3L11 9M15 15.5a.5.5 0 0 0 .5.5A6.5 6.5 0 0 0 22 9.5a.5.5 0 0 0-.5-.5h-1.672a2 2 0 0 1-1.414-.586l-5.062-5.062a1.205 1.205 0 0 0-1.704 0L9.352 5.648a1.205 1.205 0 0 0 0 1.704l5.062 5.062A2 2 0 0 1 15 13.828z",
    },
    "hard-hat": {
      says: "Hard hat",
      words: "builder building construction renovation helmet",
      outline:
        "M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5M14 6a6 6 0 0 1 6 6v3M4 15v-3a6 6 0 0 1 6-6M3 15h18a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z",
    },
  },
  "Food and drink": {
    utensils: {
      says: "Knife and fork",
      words: "dinner lunch supper restaurant food eat eating meal menu cutlery takeaway",
      outline:
        "M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7",
    },
    "chef-hat": {
      says: "Chef’s hat",
      words: "chef cook cooking recipe bake baking dinner stuffing",
      outline:
        "M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1ZM6 17h12",
    },
    "cooking-pot": {
      says: "Cooking pot",
      words: "cooking cook recipe dinner meal menu stew pan",
      outline:
        "M2 12h20M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8M0 0m4 8 16-4M0 0m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8",
    },
    soup: {
      says: "Soup",
      words: "lunch stew broth hot",
      outline:
        "M11.248 3c.273.1.808.53.747 1.36-.05.83-.938 1.2-.989 2.02-.06.78.333 1.24.727 1.62M16.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.725 1.62M19.5 12 22 6M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12zM6.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.735 1.62M7 21h10",
    },
    salad: {
      says: "Salad",
      words: "lunch diet healthy vegetarian vegan",
      outline:
        "M19.496 12a2.5 2.5 0 0 0 .399-2.214A2 2 0 0 0 20.32 6.5 2 2 0 0 0 19 3a2 2 0 0 0-1.5.68 2 2 0 0 0-3.287.424 2.5 2.5 0 0 0-3.189 2.06A3 3 0 0 0 12 12l4-4M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12zM7 21h10M9.85 6.907A3.5 3.5 0 0 0 5.05 12",
    },
    "bowl-chopsticks": {
      says: "Bowl and chopsticks",
      words: "noodle ramen rice sushi asian chinese japanese",
      outline:
        "M0 0m14 12 4-9M0 0m22 5-4 7M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12zM5 11.95a3.5 3.5 0 1 1 5 0M7 21h10",
    },
    pizza: {
      says: "Pizza",
      words: "takeaway takeout italian",
      outline:
        "M0 0m12 14-1 1M0 0m13.75 18.25-1.25 1.42M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12M18.8 9.3a1 1 0 0 0 2.1 7.7M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z",
    },
    sandwich: {
      says: "Sandwich",
      words: "lunch lunchbox picnic toast",
      outline:
        "M0 0m2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9M0 0m6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2M3 11h18a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z",
    },
    hamburger: {
      says: "Burger",
      words: "hamburger takeaway takeout barbecue bbq",
      outline:
        "M12 16H4a2 2 0 1 1 0-4h16a2 2 0 1 1 0 4h-4.25M5 12a2 2 0 0 1-2-2 9 7 0 0 1 18 0 2 2 0 0 1-2 2M5 16a2 2 0 0 0-2 2 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 2 2 0 0 0-2-2M0 0m6.67 12 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2",
    },
    beef: {
      says: "Steak",
      words: "beef meat butcher barbecue bbq",
      outline:
        "M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3M0 0m18.5 6 1.754 3.5a6.48 6.48 0 0 1-1.854 8.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5M10 8.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
    },
    ham: {
      says: "Ham",
      words: "meat roast goose turkey chicken butcher",
      outline:
        "M13.144 21.144A7.274 10.445 45 1 0 2.856 10.856M13.144 21.144A7.274 4.365 45 0 0 2.856 10.856a7.274 4.365 45 0 0 10.288 10.288M16.565 10.435 18.6 8.4a2.501 2.501 0 1 0 1.65-4.65 2.5 2.5 0 1 0-4.66 1.66l-2.024 2.025M0 0m8.5 16.5-1-1",
    },
    fish: {
      says: "Fish",
      words: "fishing seafood aquarium",
      outline:
        "M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6M18 12v.5M16 17.93a9.77 9.77 0 0 1 0-11.86M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4M0 0m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98",
    },
    shrimp: {
      says: "Prawn",
      words: "shrimp seafood shellfish",
      outline:
        "M10 2a3.28 3.28 0 0 0 3.227 1.798l6.17-.561A1 1 0 1 1 19.614 8H8.5a6.44 6.44 0 0 0-5.63 9.75A6.5 6.5 0 0 0 8.5 21c1.38 0 2-.5 2.5-1M10 8a8.5 8.5 0 0 0 0 8M11 22c-.5-.5-1.12-1-2.5-1a1 1 0 0 1 0-5H12a7 7 0 0 0 7-7V8M13 12h.01M8 16c-2 0-4.5-4-4-6",
    },
    "egg-fried": {
      says: "Fried egg",
      words: "egg breakfast brunch",
      outline:
        "M8 12.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M3 8c0-3.5 2.5-6 6.5-6 5 0 4.83 3 7.5 5s5 2 5 6c0 4.5-2.5 6.5-7 6.5-2.5 0-2.5 2.5-6 2.5s-7-2-7-5.5c0-3 1.5-3 1.5-5C3.5 10 3 9 3 8",
    },
    cheese: {
      says: "Cheese",
      words: "dairy fondue",
      outline:
        "M14 11a3 3 0 0 1-6 0 5 5 0 0 1 6 0M14.292 2.436a1.55 1.55 0 0 1 1.463-.088l.278.13A10.33 10.33 0 0 1 22 11v8a2 2 0 0 1-2 2h-1.75a.28.28 0 0 1-.265-.25 2 2 0 0 0-3.97 0 .28.28 0 0 1-.265.25H4a2 2 0 0 1-2-2v-.75a.28.28 0 0 1 .25-.265 2 2 0 0 0-.046-3.975.21.21 0 0 1-.204-.214v-2.678a2 2 0 0 1 .952-1.703l6.062-3.732a.3.3 0 0 1 .27-.002A2.5 2.5 0 0 0 13 3.5l-.002-.104a.3.3 0 0 1 .122-.24zM22 11h-8M8 11H2",
    },
    croissant: {
      says: "Croissant",
      words: "breakfast brunch bakery pastry",
      outline:
        "M10.2 18H4.774a1.5 1.5 0 0 1-1.352-.97 11 11 0 0 1 .132-6.487M18 10.2V4.774a1.5 1.5 0 0 0-.97-1.352 11 11 0 0 0-6.486.132M18 5a4 3 0 0 1 4 3 2 2 0 0 1-2 2 10 10 0 0 0-5.139 1.42M5 18a3 4 0 0 0 3 4 2 2 0 0 0 2-2 10 10 0 0 1 1.42-5.14M8.709 2.554a10 10 0 0 0-6.155 6.155 1.5 1.5 0 0 0 .676 1.626l9.807 5.42a2 2 0 0 0 2.718-2.718l-5.42-9.807a1.5 1.5 0 0 0-1.626-.676",
    },
    wheat: {
      says: "Wheat",
      words: "bread flour baking bakery gluten harvest sourdough",
      outline:
        "M2 22 16 8M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0",
    },
    apple: {
      says: "Apple",
      words: "fruit snack healthy orchard",
      outline:
        "M12 6.528V3a1 1 0 0 1 1-1M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21",
    },
    banana: {
      says: "Banana",
      words: "fruit snack",
      outline:
        "M4 13c3.5-2 8-2 10 2a5.5 5.5 0 0 1 8 5M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11",
    },
    cherry: {
      says: "Cherry",
      words: "fruit",
      outline:
        "M2 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3M12 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3M7 14c3.22-2.91 4.29-8.75 5-12 1.66 2.38 4.94 9 5 12M22 9c-4.29 0-7.14-2.33-10-7 5.71 0 10 4.67 10 7",
    },
    citrus: {
      says: "Orange",
      words: "lemon lime citrus fruit juice",
      outline:
        "M21.66 17.67a1.08 1.08 0 0 1-.04 1.6A12 12 0 0 1 4.73 2.38a1.1 1.1 0 0 1 1.61-.04zM19.65 15.66A8 8 0 0 1 8.35 4.34M0 0m14 10-5.5 5.5M14 17.85V10H6.15",
    },
    grape: {
      says: "Grapes",
      words: "grape fruit vineyard",
      outline:
        "M22 5V2l-5.89 5.89M13.600000000000001 15.89a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M5.109999999999999 7.4a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M9.35 11.65a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M10.91 5.85a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15.149999999999999 10.09a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M3.5599999999999996 13.2a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M7.800000000000001 17.44a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M2 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    avocado: {
      says: "Avocado",
      words: "guacamole healthy",
      outline:
        "M13.465 3.464a5 5 0 0 1 7.07 0 5 5 0 0 1 0 7.072c-1.204 1.203-2.38 2.89-2.614 4.577A8 8 0 1 1 8.886 6.08c1.687-.235 3.375-1.41 4.579-2.615M7 14a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    carrot: {
      says: "Carrot",
      words: "vegetable veg groceries",
      outline:
        "M15 16a1 1 0 0 0-7-7q-4 4-5.987 12.385a.5.5 0 0 0 .602.602Q11 20 15 16l-3-3M15 9q4 4 7 0-3-4-7 0 4-4 0-7-4 3 0 7M0 0m8 15-2.58-2.58",
    },
    broccoli: {
      says: "Broccoli",
      words: "vegetable veg healthy",
      outline:
        "M10 13a3 3 0 0 1-2.121-5.121M15.606 14.204c-3.5 1.5-5.899 4.503-8.899 7.503A1 1 0 0 1 6 22c-2 0-4-2-4-4a1 1 0 0 1 .293-.707c1.911-1.911 3.823-3.578 5.347-5.441M16.573 14.737A4 4 0 0 1 14 11M7.14 10.907a4 4 0 1 1 2.756-7.43A4 4 0 0 1 16.7 4.48a2 2 0 0 1 2.82 2.82 4 4 0 0 1 1.002 6.805 4 4 0 1 1-7.51 1.59",
    },
    milk: {
      says: "Milk",
      words: "dairy groceries bottle",
      outline:
        "M8 2h8M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0",
    },
    coffee: {
      says: "Coffee",
      words: "tea breakfast cafe espresso mug",
      outline:
        "M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2",
    },
    "cup-soda": {
      says: "Fizzy drink",
      words: "drink soda juice cola cinema",
      outline:
        "M0 0m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8M5 8h14M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0M0 0m12 8 1-6h2",
    },
    "glass-water": {
      says: "Glass of water",
      words: "drink thirsty hydration",
      outline:
        "M5.116 4.104A1 1 0 0 1 6.11 3h11.78a1 1 0 0 1 .994 1.105L17.19 20.21A2 2 0 0 1 15.2 22H8.8a2 2 0 0 1-2-1.79zM6 12a5 5 0 0 1 6 0 5 5 0 0 0 6 0",
    },
    wine: {
      says: "Wine",
      words: "drink dinner bar tasting cellar",
      outline:
        "M8 22h8M7 10h10M12 15v7M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z",
    },
    beer: {
      says: "Beer",
      words: "drink pub bar brewery",
      outline:
        "M17 11h1a3 3 0 0 1 0 6h-1M9 12v6M13 12v6M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8",
    },
    martini: {
      says: "Cocktail",
      words: "martini drink bar",
      outline:
        "M12 12 4.207 4.207A.707.707 0 0 1 4.707 3h14.586a.707.707 0 0 1 .5 1.207zM12 12v10M7 22h10",
    },
    cake: {
      says: "Cake",
      words: "birthday baking bake",
      outline:
        "M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01",
    },
    "cake-slice": {
      says: "Slice of cake",
      words: "cake dessert birthday pudding",
      outline:
        "M16 13H3M16 17H3M0 0m7.2 7.9-3.388 2.5A2 2 0 0 0 3 12.01V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8.654c0-2-2.44-6.026-6.44-8.026a1 1 0 0 0-1.082.057L10.4 5.6M7 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    cupcake: {
      says: "Cupcake",
      words: "cake baking bake dessert muffin",
      outline:
        "M12 22v-9M14 4h1a3 3 0 0 1 3 3l-.004.125A4 4 0 0 1 21 11v2M0 0m15.5 22 1.5-9M21 13a1 1 0 0 1 .919 1.394l-2.74 6.394A2 2 0 0 1 17.34 22H6.659a2 2 0 0 1-1.838-1.212l-2.74-6.394A1 1 0 0 1 3 13zM3 13v-2a4 4 0 0 1 3.003-3.875L6 7a3 3 0 0 1 3-3h1M8.5 22 7 13M10 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    cookie: {
      says: "Cookie",
      words: "biscuit cookies baking bake snack",
      outline:
        "M11 17h.01M11.496 2c.324-.016.558.292.529.615a4 4 0 0 0 4.235 4.368.713.713 0 0 1 .758.757 4 4 0 0 0 4.366 4.237c.323-.03.63.204.614.527a10 10 0 0 1-2.915 6.566A1 1 0 1 1 4.93 4.918 10 10 0 0 1 11.496 2M12 12h.01M16 16h.01M16 3h.01M21 4h.01M21 8h.01M7 14h.01M9 8h.01",
    },
    donut: {
      says: "Doughnut",
      words: "donut snack dessert",
      outline:
        "M20.5 10a2.5 2.5 0 0 1-2.4-3H18a2.95 2.95 0 0 1-2.6-4.4 10 10 0 1 0 6.3 7.1c-.3.2-.8.3-1.2.3M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    candy: {
      says: "Sweet",
      words: "candy treat",
      outline:
        "M10 7v10.9M14 6.1V17M16 7V3a1 1 0 0 1 1.707-.707 2.5 2.5 0 0 0 2.152.717 1 1 0 0 1 1.131 1.131 2.5 2.5 0 0 0 .717 2.152A1 1 0 0 1 21 8h-4M16.536 7.465a5 5 0 0 0-7.072 0l-2 2a5 5 0 0 0 0 7.07 5 5 0 0 0 7.072 0l2-2a5 5 0 0 0 0-7.07M8 17v4a1 1 0 0 1-1.707.707 2.5 2.5 0 0 0-2.152-.717 1 1 0 0 1-1.131-1.131 2.5 2.5 0 0 0-.717-2.152A1 1 0 0 1 3 16h4",
    },
    "chocolate-bar": {
      says: "Chocolate",
      words: "treat easter",
      outline:
        "M12 2v10M17 12V4.4a.4.4 0 0 0-.4-.4A1.6 1.6 0 0 1 15 2.4a.4.4 0 0 0-.4-.4H9a2 2 0 0 0-2 2v8M5 14a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1 2 2 0 0 1-.9-.203l-1.2-.594a2 2 0 0 0-1.8 0l-1.2.594a2 2 0 0 1-1.8 0l-1.2-.594a2 2 0 0 0-1.8 0l-1.2.594a2 2 0 0 1-.9.198A1 1 0 0 1 5 16zM7 16.748V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3.252M7 7h10",
    },
    "ice-cream-cone": {
      says: "Ice cream",
      words: "dessert summer gelato",
      outline:
        "M0 0m7 11 4.08 10.35a1 1 0 0 0 1.84 0L17 11M17 7A5 5 0 0 0 7 7M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4",
    },
  },
  "Shopping and money": {
    "shopping-basket": {
      says: "Shopping basket",
      words: "shopping grocery shop supermarket food market",
      outline:
        "M0 0m15 11-1 9M0 0m19 11-4-7M2 11h20M0 0m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4M4.5 15.5h15M0 0m5 11 4-7M0 0m9 11 1 9",
    },
    "shopping-cart": {
      says: "Shopping trolley",
      words: "shopping grocery shop supermarket cart",
      outline:
        "M0 0m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25M16 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    "shopping-bag": {
      says: "Shopping bag",
      words: "shopping bag shop clothes",
      outline:
        "M16 10a4 4 0 0 1-8 0M3.103 6.034h17.794M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z",
    },
    handbag: {
      says: "Handbag",
      words: "bag purse fashion",
      outline:
        "M2.048 18.566A2 2 0 0 0 4 21h16a2 2 0 0 0 1.952-2.434l-2-9A2 2 0 0 0 18 8H6a2 2 0 0 0-1.952 1.566zM8 11V6a4 4 0 0 1 8 0v5",
    },
    store: {
      says: "Shop",
      words: "store market shopping",
      outline:
        "M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05",
    },
    tag: {
      says: "Price tag",
      words: "price sale sell selling discount label deal",
      outline:
        "M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42zM7 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0",
    },
    barcode: {
      says: "Barcode",
      words: "loyalty membership code",
      outline: "M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14",
    },
    receipt: {
      says: "Receipt",
      words: "bill tax expense invoice subscription rent warranty costs",
      outline:
        "M12 17V7M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z",
    },
    "credit-card": {
      says: "Credit card",
      words: "card payment loan debt subscription",
      outline:
        "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM2 10L22 10M6 14h2",
    },
    banknote: {
      says: "Banknote",
      words: "money cash salary wages rent pay allowance",
      outline:
        "M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 12h.01M18 12h.01",
    },
    coins: {
      says: "Coins",
      words: "money savings change coin",
      outline:
        "M13.744 17.736a6 6 0 1 1-7.48-7.48M15 6h1v4M0 0m6.134 14.768.866-.5 2 3.464M10 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0",
    },
    "piggy-bank": {
      says: "Piggy bank",
      words: "saving save fund money pension emergency",
      outline:
        "M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1zM16 10h.01M2 8v1a2 2 0 0 0 2 2h1",
    },
    landmark: {
      says: "Bank",
      words: "museum government tax mortgage loan council monument",
      outline:
        "M10 18v-7M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949zM14 18v-7M18 18v-7M3 22h18M6 18v-7",
    },
    calculator: {
      says: "Calculator",
      words: "budget tax math accounts accounting costs",
      outline:
        "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM8 6L16 6M16 14L16 18M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01",
    },
    "chart-line": {
      says: "Chart",
      words: "investment shares pension progress statistics graph",
      outline: "M3 3v16a2 2 0 0 0 2 2h16M0 0m19 9-5 5-4-4-3 3",
    },
    gem: {
      says: "Diamond",
      words: "wedding engagement ring jewellery jewelry anniversary gem precious",
      outline:
        "M10.5 3 8 9l4 13 4-13-2.5-6M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3zM2 9h20",
    },
  },
  Animals: {
    "paw-print": {
      says: "Paw print",
      words: "pet vet animal dog cat zoo",
      outline:
        "M9 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M18 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z",
    },
    dog: {
      says: "Dog",
      words: "puppy vet pet walk",
      outline:
        "M11.25 16.25h1.5L12 17zM16 14v.5M4.42 11.247A13.2 13.2 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.7 11.7 0 0 0-.493-3.309M8 14v.5M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.5 7.5 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5",
    },
    cat: {
      says: "Cat",
      words: "kitten vet pet litter",
      outline:
        "M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7s4.72.23 6.5 2.23A9 9 0 0 1 12 5M8 14v.5M16 14v.5M11.25 16.25h1.5L12 17z",
    },
    rabbit: {
      says: "Rabbit",
      words: "bunny easter pet hamster",
      outline:
        "M13 16a3 3 0 0 1 2.24 5M18 12h.01M18 21h-8a4 4 0 0 1-4-4 7 7 0 0 1 7-7h.2L9.6 6.4a1 1 0 1 1 2.8-2.8L15.8 7h.2c3.3 0 6 2.7 6 6v1a2 2 0 0 1-2 2h-1a3 3 0 0 0-3 3M20 8.54V4a2 2 0 1 0-4 0v3M7.612 12.524a3 3 0 1 0-1.6 4.3",
    },
    bird: {
      says: "Bird",
      words: "birdwatching parrot",
      outline:
        "M16 7h.01M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20M0 0m20 7 2 .5-2 .5M10 18v3M14 17.75V21M7 18a6 6 0 0 0 3.84-10.61",
    },
    duck: {
      says: "Duck",
      words: "pond",
      outline:
        "M14 7.5h.01M17.744 6H20a2 2 0 0 1 0 4h-2.758M9 18H7a5 5 0 0 1-5-5 1 1 0 0 1 1-1h7.5a.5.5 0 0 0 .3-.9 4.5 4.5 0 1 1 5.117.197A4.75 4.75 0 0 1 20 16a8 6 0 0 1-15.87 1.1",
    },
    squirrel: {
      says: "Squirrel",
      words: "wildlife",
      outline:
        "M15.236 22a3 3 0 0 0-2.2-5M16 20a3 3 0 0 1 3-3h1a2 2 0 0 0 2-2v-2a4 4 0 0 0-4-4V4M18 13h.01M18 6a4 4 0 0 0-4 4 7 7 0 0 0-7 7c0-5 4-5 4-10.5a4.5 4.5 0 1 0-9 0 2.5 2.5 0 0 0 5 0C7 10 3 11 3 17c0 2.8 2.2 5 5 5h10",
    },
    turtle: {
      says: "Turtle",
      words: "tortoise pet",
      outline:
        "M0 0m12 10 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a8 8 0 1 0-16 0v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3l2-4zM4.82 7.9 8 10M15.18 7.9 12 10M16.93 10H20a2 2 0 0 1 0 4H2",
    },
    panda: {
      says: "Panda",
      words: "bear zoo teddy",
      outline:
        "M11.25 17.25h1.5L12 18zM0 0m15 12 2 2M17.902 6.599a8 8 0 0 0-.5-.5M2 14.5C2 19.47 6.48 22 12 22s10-2.53 10-7.5a10 10 0 0 0-1.3-4.83 4.5 4.5 0 1 0-7.05-5.5 8 8 0 0 0-3.3 0 4.5 4.5 0 1 0-7.04 5.5A10 10 0 0 0 2 14.5M6.099 6.599a8 8 0 0 1 .5-.5M0 0m9 12-2 2",
    },
    snail: {
      says: "Snail",
      words: "slow slug",
      outline:
        "M2 13a6 6 0 1 0 12 0 4 4 0 1 0-8 0 2 2 0 0 0 4 0M2 13a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M2 21h12c4.4 0 8-3.6 8-8V7a2 2 0 1 0-4 0v6M0 0m18 3 1.1 2.2M0 0m22 3-1.1 2.2",
    },
    bug: {
      says: "Beetle",
      words: "bug insect pest",
      outline:
        "M12 20v-9M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4zM14.12 3.88 16 2M21 21a4 4 0 0 0-3.81-4M21 5a4 4 0 0 1-3.55 3.97M22 13h-4M3 21a4 4 0 0 1 3.81-4M3 5a4 4 0 0 0 3.55 3.97M6 13H2M0 0m8 2 1.88 1.88M9 7.13V6a3 3 0 1 1 6 0v1.13",
    },
    bone: {
      says: "Bone",
      words: "treats dog",
      outline:
        "M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z",
    },
    doghouse: {
      says: "Doghouse",
      words: "kennel dog",
      outline:
        "M0 0m2 9.718 8.82-6.333a2 2 0 0 1 2.36 0L22 9.718M0 0m20 8.282-1.007 10.902A2 2 0 0 1 17 21H7a2 2 0 0 1-1.992-1.816L4 8.282M8.5 9.938a7 7 0 0 1 7 0M9 21v-5a3 3 0 0 1 6 0v5",
    },
    birdhouse: {
      says: "Birdhouse",
      words: "birds nest feeder",
      outline:
        "M12 18v4M0 0m17 18 1.956-11.468M0 0m3 8 7.82-5.615a2 2 0 0 1 2.36 0L21 8M4 18h16M7 18 5.044 6.532M10 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
  },
  "Garden and plants": {
    "flower-2": {
      says: "Flower",
      words: "garden gardening bouquet florist spring",
      outline:
        "M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1M10 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 10v12M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5ZM12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z",
    },
    rose: {
      says: "Rose",
      words: "flowers valentine anniversary romantic date",
      outline:
        "M17 10h-1a4 4 0 1 1 4-4v.534M17 6h1a4 4 0 0 1 1.42 7.74l-2.29.87a6 6 0 0 1-5.339-10.68l2.069-1.31M4.5 17c2.8-.5 4.4 0 5.5.8s1.8 2.2 2.3 3.7c-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2M9.77 12C4 15 2 22 2 22M15 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    sprout: {
      says: "Sprout",
      words: "seed seedling plant garden gardening spring grow",
      outline:
        "M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4M5 21h14",
    },
    leaf: {
      says: "Leaf",
      words: "leaves autumn herb sage plant nature eco",
      outline:
        "M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13",
    },
    clover: {
      says: "Clover",
      words: "luck lucky",
      outline:
        "M16.17 7.83 2 22M4.02 12a2.827 2.827 0 1 1 3.81-4.17A2.827 2.827 0 1 1 12 4.02a2.827 2.827 0 1 1 4.17 3.81A2.827 2.827 0 1 1 19.98 12a2.827 2.827 0 1 1-3.81 4.17A2.827 2.827 0 1 1 12 19.98a2.827 2.827 0 1 1-4.17-3.81A1 1 0 1 1 4 12M0 0m7.83 7.83 8.34 8.34",
    },
    "plant-pot": {
      says: "Plant pot",
      words: "plant pot garden gardening watering houseplant water",
      outline:
        "M14 8.536V6a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V4a4 4 0 0 1-4 4 4 4 0 0 0-4 4 5 5 0 0 1-8-4 5 5 0 0 1 8 4c0 2 1 3 1 5M0 0m18 17-1.085 3.58A2 2 0 0 1 15 22H9.002a2 2 0 0 1-1.913-1.418L6 17M5 17h14",
    },
    "tree-deciduous": {
      says: "Tree",
      words: "autumn park nature",
      outline:
        "M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19ZM12 19v3",
    },
    "tree-pine": {
      says: "Pine tree",
      words: "tree christmas xmas forest advent",
      outline:
        "M0 0m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17ZM12 22v-3",
    },
    "tree-palm": {
      says: "Palm tree",
      words: "palm beach holiday tropical island",
      outline:
        "M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14",
    },
    trees: {
      says: "Trees",
      words: "forest wood park nature walk",
      outline:
        "M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0M7 16v6M13 19v3M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5",
    },
    shovel: {
      says: "Shovel",
      words: "spade dig digging garden gardening snow",
      outline:
        "M21.56 4.56a1.5 1.5 0 0 1 0 2.122l-.47.47a3 3 0 0 1-4.212-.03 3 3 0 0 1 0-4.243l.44-.44a1.5 1.5 0 0 1 2.121 0zM3 22a1 1 0 0 1-1-1v-3.586a1 1 0 0 1 .293-.707l3.355-3.355a1.205 1.205 0 0 1 1.704 0l3.296 3.296a1.205 1.205 0 0 1 0 1.704l-3.355 3.355a1 1 0 0 1-.707.293zM0 0m9 15 7.879-7.878",
    },
    trowel: {
      says: "Trowel",
      words: "garden gardening weeding",
      outline:
        "M11.612 6.64A1.414 1.414 0 0 0 11 9l6 6a1.414 1.414 0 0 0 2.36-.612l2.602-9.113a1 1 0 0 0-1.237-1.237zM5.627 19.373a1 1 0 0 1-3-3l2.746-2.746a1 1 0 0 1 3 3zM8.379 13.621 9 13a1.414 1.414 0 0 1 2 0 1.414 1.414 0 0 0 2 0l3-3",
    },
    tractor: {
      says: "Tractor",
      words: "farm harvest lawn mowing mow grass",
      outline:
        "M0 0m10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20M16 18h-5M18 5a1 1 0 0 0-1 1v5.573M3 4h8.129a1 1 0 0 1 .99.863L13 11.246M4 11V4M7 15h.01M8 10.1V4M16 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M2 15a5 5 0 1 0 10 0a5 5 0 1 0 -10 0",
    },
  },
  "Weather and outdoors": {
    sun: {
      says: "Sun",
      words: "sunny summer weather hot morning",
      outline:
        "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2v2M12 20v2M0 0m4.93 4.93 1.41 1.41M0 0m17.66 17.66 1.41 1.41M2 12h2M20 12h2M0 0m6.34 17.66-1.41 1.41M0 0m19.07 4.93-1.41 1.41",
    },
    moon: {
      says: "Moon",
      words: "night bedtime sleep evening",
      outline:
        "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
    },
    cloud: {
      says: "Cloud",
      words: "weather cloudy storage backup",
      outline: "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9",
    },
    "cloud-rain": {
      says: "Rain",
      words: "rainy weather shower autumn",
      outline: "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M16 14v6M8 14v6M12 16v6",
    },
    "cloud-lightning": {
      says: "Storm",
      words: "thunder lightning weather",
      outline: "M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973M0 0m13 12-3 5h4l-3 5",
    },
    snowflake: {
      says: "Snowflake",
      words: "snow winter christmas xmas cold ski skiing frost freezer frozen",
      outline:
        "M2 12L22 12M12 2L12 22M0 0m20 16-4-4 4-4M0 0m4 8 4 4-4 4M0 0m16 4-4 4-4-4M0 0m8 20 4-4 4 4",
    },
    umbrella: {
      says: "Umbrella",
      words: "insurance rain rainy",
      outline:
        "M12 13v7a2 2 0 0 0 4 0M12 2v2M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z",
    },
    rainbow: {
      says: "Rainbow",
      words: "pride colours weather",
      outline: "M22 17a10 10 0 0 0-20 0M6 17a6 6 0 0 1 12 0M10 17a2 2 0 0 1 4 0",
    },
    wind: {
      says: "Wind",
      words: "windy weather air",
      outline: "M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2",
    },
    thermometer: {
      says: "Thermometer",
      words: "temperature fever weather ill sick",
      outline: "M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0",
    },
    sunrise: {
      says: "Sunrise",
      words: "morning sunset dawn early",
      outline:
        "M12 3v6M16 17a4 4 0 0 0-8 0M0 0m19.07 9.93-1.41 1.41M2 17h2M20 17h2M22 21H2M0 0m4.93 9.93 1.41 1.41M0 0m9 6 3-3 3 3",
    },
    mountain: {
      says: "Mountain",
      words: "hike hiking climbing cabin ski skiing summit",
      outline:
        "M9.895 2.553a1 1 0 0 0-1.777-.021l-.061.135-6 17A1 1 0 0 0 3 21h18a1 1 0 0 0 .942-1.336l-5-14a1 1 0 0 0-1.717-.296l-1.208 1.993a1 1 0 0 1-1.752-.067z",
    },
    "waves-horizontal": {
      says: "Waves",
      words: "sea ocean beach swimming pool lake river coast",
      outline: "M2 12q2.5 2 5 0t5 0 5 0 5 0M2 19q2.5 2 5 0t5 0 5 0 5 0M2 5q2.5 2 5 0t5 0 5 0 5 0",
    },
    tent: {
      says: "Tent",
      words: "camping camp campsite festival scouts",
      outline: "M3.5 21 14 3M20.5 21 10 3M15.5 21 12 15l-3.5 6M2 21h20",
    },
    "flame-kindling": {
      says: "Campfire",
      words: "fire camping bonfire barbecue bbq",
      outline:
        "M12 2c1 3 2.5 3.5 3.5 4.5A5 5 0 0 1 17 10a5 5 0 1 1-10 0c0-.3 0-.6.1-.9a2 2 0 1 0 3.3-2C8 4.5 11 2 12 2M0 0m5 22 14-4M0 0m5 18 14 4",
    },
    compass: {
      says: "Compass",
      words: "explore adventure direction hike hiking",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M0 0m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z",
    },
    binoculars: {
      says: "Binoculars",
      words: "birdwatching safari wildlife",
      outline:
        "M10 10h4M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3M20 21a2 2 0 0 0 2-2v-3.851c0-1.39-2-2.962-2-4.829V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2zM22 16H2M4 21a2 2 0 0 1-2-2v-3.851c0-1.39 2-2.962 2-4.829V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2zM9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3",
    },
    footprints: {
      says: "Footprints",
      words: "walk hike hiking steps",
      outline:
        "M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0M16 17h4M4 13h4",
    },
    parasol: {
      says: "Parasol",
      words: "beach summer holiday vacation seaside",
      outline:
        "M12.5 11.134 18.196 21M20.425 5.299a10 10 0 0 0-16.941 9.78c.183.563.843.774 1.355.478L20.16 6.711c.512-.296.66-.973.264-1.413M21 21H3",
    },
    shell: {
      says: "Shell",
      words: "beach seaside sea",
      outline:
        "M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44",
    },
  },
  "Getting around": {
    plane: {
      says: "Plane",
      words: "flight fly trip travel holiday vacation airport abroad",
      outline:
        "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
    },
    "train-front": {
      says: "Train",
      words: "railway station commute",
      outline:
        "M8 3.1V7a4 4 0 0 0 8 0V3.1M0 0m9 15-1-1M0 0m15 15 1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5ZM0 0m8 19-2 3M0 0m16 19 2 3",
    },
    "tram-front": {
      says: "Tram",
      words: "subway underground metro commute",
      outline:
        "M6 3h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2zM4 11h16M12 3v8M0 0m8 19-2 3M0 0m18 22-2-3M8 15h.01M16 15h.01",
    },
    bus: {
      says: "Bus",
      words: "buses coach commute",
      outline:
        "M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 18h5M14 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    car: {
      says: "Car",
      words: "drive driving garage mot parking tyres",
      outline:
        "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 17h6M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    "car-taxi-front": {
      says: "Taxi",
      words: "cab uber airport",
      outline:
        "M10 2h4M0 0m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8M7 14h.01M17 14h.01M5 10h14a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2zM5 18v2M19 18v2",
    },
    truck: {
      says: "Truck",
      words: "van lorry moving removals delivery",
      outline:
        "M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    caravan: {
      says: "Caravan",
      words: "campervan camper holiday road",
      outline:
        "M18 19V9a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v8a2 2 0 0 0 2 2h2M2 9h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H2M22 17v1a1 1 0 0 1-1 1H10v-9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9M6 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    moped: {
      says: "Moped",
      words: "vespa",
      outline:
        "M0 0m18.16 14.12-2.927-8.447A1 1 0 0 0 14.288 5H13M19 10a7 7 0 0 0-6.928 6M2 10h5.5a3 3 0 0 1 2.747 1.795l1.669 3.803A1 1 0 0 1 11.01 17H8M16 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M2 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    motorbike: {
      says: "Motorbike",
      words: "motorcycle",
      outline:
        "M0 0m18 14-1-3M0 0m3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5M16 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M2 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    scooter: {
      says: "Scooter",
      words: "scooting",
      outline:
        "M21 4h-3.5l2 11.05M6.95 17h5.142c.523 0 .95-.406 1.063-.916a6.5 6.5 0 0 1 5.345-5.009M17 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M2 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
    },
    bike: {
      says: "Bike",
      words: "bicycle cycle cycling",
      outline:
        "M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 17.5V14l-3-3 4-3 2 3h2",
    },
    ship: {
      says: "Ship",
      words: "ferry cruise boat",
      outline:
        "M12 2v2M12 9.189V13M19 12V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6M19.38 19A11.6 11.6 0 0 0 21 13l-8.188-3.639a2 2 0 0 0-1.624 0L3 13.001a11.6 11.6 0 0 0 2.81 7.76M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1",
    },
    sailboat: {
      says: "Sailing boat",
      words: "sailing boat sail yacht",
      outline:
        "M10 2v15M7 22a4 4 0 0 1-4-4 1 1 0 0 1 1-1h16a1 1 0 0 1 1 1 4 4 0 0 1-4 4zM9.159 2.46a1 1 0 0 1 1.521-.193l9.977 8.98A1 1 0 0 1 20 13H4a1 1 0 0 1-.824-1.567z",
    },
    kayak: {
      says: "Kayak",
      words: "canoe rowing paddle",
      outline:
        "M18 17a1 1 0 0 0-1 1v1a2 2 0 1 0 2-2zM20.97 3.61a.45.45 0 0 0-.58-.58C10.2 6.6 6.6 10.2 3.03 20.39a.45.45 0 0 0 .58.58C13.8 17.4 17.4 13.8 20.97 3.61M0 0m6.707 6.707 10.586 10.586M7 5a2 2 0 1 0-2 2h1a1 1 0 0 0 1-1z",
    },
    "cable-car": {
      says: "Cable car",
      words: "ski skiing gondola",
      outline:
        "M10 3h.01M14 2h.01M0 0m2 9 20-5M12 12V6.5M7 12h10a3 3 0 0 1 3 3v4a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-4a3 3 0 0 1 3 -3zM9 12v5M15 12v5M4 17h16",
    },
    helicopter: {
      says: "Helicopter",
      words: "",
      outline:
        "M11 17v4M14 3v8a2 2 0 0 0 2 2h5.865M17 17v4M18 17a4 4 0 0 0 4-4 8 6 0 0 0-8-6 6 5 0 0 0-6 5v3a2 2 0 0 0 2 2zM2 10v5M6 3h16M7 21h14M8 13H2",
    },
    fuel: {
      says: "Fuel",
      words: "petrol diesel gas car",
      outline:
        "M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16M2 21h13M3 9h11",
    },
    "ev-charger": {
      says: "Car charger",
      words: "charger car charging electric",
      outline:
        "M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16M2 21h13M3 7h11M0 0m9 11-2 3h3l-2 3",
    },
    "steering-wheel": {
      says: "Steering wheel",
      words: "driving licence car",
      outline:
        "M10.07 11.483 2.341 9.412M12 22v-8M0 0m13.933 11.483 7.728-2.071M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    road: {
      says: "Road",
      words: "motorway drive route street",
      outline:
        "M12 17v4M12 5V3M12 9v3M2.077 18.449A2 2 0 0 0 4 21h16a2 2 0 0 0 1.924-2.55l-4-14A2 2 0 0 0 16 3H8a2 2 0 0 0-1.924 1.45z",
    },
    map: {
      says: "Map",
      words: "trip travel route itinerary directions",
      outline:
        "M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15",
    },
    "map-pin": {
      says: "Map pin",
      words: "place address location visit",
      outline:
        "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    globe: {
      says: "Globe",
      words: "world travel abroad passport visa language website internet",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20",
    },
    luggage: {
      says: "Suitcase",
      words: "luggage pack packing trip travel holiday vacation weekend",
      outline:
        "M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14M10 20h4M14 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    backpack: {
      says: "Backpack",
      words: "rucksack bag school trip pack packing hike",
      outline:
        "M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 10h8M8 18h8M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2",
    },
    "tickets-plane": {
      says: "Flight tickets",
      words: "flight boarding ticket airport",
      outline:
        "M10.5 17h1.227a2 2 0 0 0 1.345-.52L18 12M0 0m12 13.5 3.794.506M0 0m3.173 8.18 11-5a2 2 0 0 1 2.647.993L18.56 8M6 10V8M6 14v1M6 19v2M4 8h16a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2z",
    },
    anchor: {
      says: "Anchor",
      words: "harbour harbor port boat",
      outline: "M12 6v16M0 0m19 13 2-1a9 9 0 0 1-18 0l2 1M9 11h6M10 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    lighthouse: {
      says: "Lighthouse",
      words: "coast",
      outline:
        "M12 3V2M16.066 16.865 7 22l2-11V6a3 3 0 0 1 6 0v5l2 11M0 0m19.792 4.5.866-.5M0 0m19.797 13.5.866.5M21 9h1M3 9H2M0 0m4.203 13.5-.866.5M4.208 4.5 3.342 4M5.5 22h13M0 0m7.932 16.875 7.377-4.178M8 11h8M8 7h8",
    },
    castle: {
      says: "Castle",
      words: "sightseeing history fairytale",
      outline:
        "M10 5V3M14 5V3M15 21v-3a3 3 0 0 0-6 0v3M18 3v8M18 5H6M22 11H2M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9M6 3v8",
    },
    "ferris-wheel": {
      says: "Ferris wheel",
      words: "fair funfair theme park",
      outline:
        "M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 2v4M0 0m6.8 15-3.5 2M0 0m20.7 7-3.5 2M6.8 9 3.3 7M0 0m20.7 17-3.5-2M0 0m9 22 3-8 3 8M8 22h8M18 18.7a9 9 0 1 0-12 0",
    },
  },
  "Sport and games": {
    football: {
      says: "Football",
      words: "soccer match practice sport",
      outline:
        "M0 0m12 7.055-4.703 3.417-2.905-.944M0 0m15.651 21.312 1.051-2.84-1.795-2.471 1.797-5.53L12 7.056V4M0 0m16.702 18.472 3.026-.122M0 0m16.704 10.472 2.905-.944.819-2.915M0 0m19.609 9.528 2.376 1.877M0 0m3.573 6.612.819 2.916-2.376 1.877M7.297 10.472 9.094 16h5.813M0 0m8.35 21.312-1.052-2.84-3.026-.122M0 0m9.094 16-1.796 2.472M9.48 2.32 12 4l2.52-1.68M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    },
    basketball: {
      says: "Basketball",
      words: "hoop sport",
      outline:
        "M19 4.9 5 19.1M2 12A10 10 0 0 0 12 2M22 12a10 10 0 0 0-10 10M0 0m5 4.9 14 14.2M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    },
    volleyball: {
      says: "Volleyball",
      words: "beach",
      outline:
        "M11 7a16 16 20 0 1 10.98 4.362M12 12a13 13 0 0 1-8.66 5M16.83 13.634a16 16 0 0 1-9.267 7.328M20.66 17A13 13 0 0 0 12 12a13 13 0 0 1 0-10M8.17 15.366a16 16 0 0 1-1.713-11.69M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    },
    "tennis-ball": {
      says: "Tennis",
      words: "padel racket sport",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M2 12A10 10 0 0 0 12 2M22 12a10 10 0 0 0-10 10",
    },
    "table-tennis": {
      says: "Table tennis",
      words: "ping pong",
      outline:
        "M20.925 15.271A9 9 0 0 0 6.636 4.636L4.775 6.497a6 6 0 0 0 0 8.486l.267.267a.5.5 0 0 1 0 .707l-2.416 2.416a1 1 0 1 0 3.001 3l2.42-2.422a.5.5 0 0 1 .708 0l.267.267a6 6 0 0 0 6.03 1.487M3.79 7.79 14 18M14 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    },
    shuttlecock: {
      says: "Badminton",
      words: "shuttlecock",
      outline:
        "M0 0m12 18-6-6-2.796 2.796a1 1 0 0 0 6 6zM0 0m19 10 2.316.772a1 1 0 0 1 .684.949v2.535a1 1 0 0 1-.713.958L12 18M0 0m3.204 14.796 6 6M0 0m6 12 2.786-9.287A1 1 0 0 1 9.744 2h2.535a1 1 0 0 1 .949.684L14 5M0 0m8 14 6-9h4a1 1 0 0 1 1 1v4l-9 6",
    },
    baseball: {
      says: "Baseball",
      words: "softball",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M2 12A10 10 0 0 0 12 2M22 12a10 10 0 0 0-10 10M0 0m11.5 8.5-2-2M0 0m14.5 17.5-2-2M0 0m17.5 14.5-2-2M0 0m8.5 11.5-2-2",
    },
    "rugby-ball": {
      says: "Rugby",
      words: "american football",
      outline:
        "M15.34 2.138A15 15 0 0 0 2.138 15.34c-.357 2.94.004 4.919.805 5.717.798.8 2.778 1.162 5.718.805A15 15 0 0 0 21.862 8.661c.357-2.94-.004-4.92-.805-5.718-.798-.8-2.778-1.162-5.717-.805M0 0m10 10 4 4M0 0m13 7 4 4M17 7 7 17M0 0m7 13 4 4",
    },
    "golf-ball": {
      says: "Golf",
      words: "sport",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M10 16h.01M13 13h.01M14 17h.01M16 10h.01M17 14h.01",
    },
    bowling: {
      says: "Bowling",
      words: "bowls",
      outline:
        "M10 14h.01M11.09 6.07a8 8 0 1 0 .32 15.81M15 5c0 1.5 1 2 1 4s-2 4-2 7c0 3.057 1.11 4.945 1.633 5.666a.85.85 0 0 0 .696.334h3.257a.85.85 0 0 0 .68-.315C20.812 20.98 22 19.084 22 16c0-3-2-5-2-7s1-2.5 1-4a3 3 0 0 0-6 0M16 9h4M6 13h.01M9 10h.01",
    },
    "boxing-glove": {
      says: "Boxing glove",
      words: "boxing karate judo martial",
      outline:
        "M12 17h3M5 7a2 2 0 0 0-2 2v2.5a5.5 5.5 0 0 0 4.1 5.32c.501.132.9.554.9 1.072V20a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2a1 1 0 0 1 .293-.707C20.293 16.293 21 14 21 12V7a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5zM7 7v4",
    },
    "hockey-stick": {
      says: "Hockey",
      words: "puck",
      outline:
        "M11 4v4c0 1.1-2.025 2-4.5 2S2 9.1 2 8V4M18.21 3.106a2 2 0 0 1 3.579 1.789l-6.895 13.789A6 6 0 0 1 9.529 22H4.5a1 1 0 0 1 0-5h5.528a2 2 0 0 0 1.788-1.105zM0 0m18.59 11.295-3.578-1.789M0 0m20.79 6.895-3.578-1.789M7 17v5M2 4a4.5 2 0 1 0 9 0a4.5 2 0 1 0 -9 0",
    },
    "ice-skate": {
      says: "Ice skate",
      words: "skate skating rink",
      outline:
        "M12 3 6.45 4.585A2 2 0 0 0 5 6.51V16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2 3 3 0 0 0-1.8-2.8L12 11l-3 1M12 2v9M12 7 9 8M16 18v4M3 22h14c2.1 0 3.9-1.1 5-2.7M8 18v4",
    },
    dumbbell: {
      says: "Dumbbell",
      words: "gym workout exercise fitness training yoga pilates weights",
      outline:
        "M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829zM0 0m2.5 21.5 1.4-1.4M0 0m20.1 3.9 1.4-1.4M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829zM0 0m9.6 14.4 4.8-4.8",
    },
    "person-running": {
      says: "Running",
      words: "run runner jog jogging marathon race",
      outline:
        "M14 21v-3.599a2 2 0 0 0-.857-1.64l-1.886-1.314a2 2 0 0 1-.74-2.317L12 8M19 11h-2.173a1 1 0 0 1-.835-.45L14.904 8.9a2 2 0 0 0-1.67-.9H9.597a2 2 0 0 0-1.485.66L6 11M4 19h2.354a2 2 0 0 0 1.725-.988l.58-.988M12 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
    "person-swimming": {
      says: "Swimming",
      words: "swim pool",
      outline:
        "M0 0m11 10-4 5M2 15q2.5 2 5 0t5 0 5 0 5 0M2 20q2.5 2 5 0t5 0 5 0 5 0M6 4s.17 4.706 5 6c.978.262 2.092.617 2.745 1C16.315 12.507 17 15 17 15M13.914 6.414a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
    "person-walking": {
      says: "Walking",
      words: "walk steps",
      outline:
        "M0 0m17 21-1.774-4.119a2 2 0 0 0-.694-.85l-2.275-1.584a2 2 0 0 1-.74-2.317L13 8M0 0m6 21 2.429-1.62a2 2 0 0 0 .788-1.031l.442-1.325M0 0m7 12 1.16-2.32a2 2 0 0 1 1.046-.962l1.436-.575A2 2 0 0 1 11.385 8h2.174a2 2 0 0 1 1.897 1.367l.282.847a2 2 0 0 0 1.003 1.156L18 12M13 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
    "fishing-rod": {
      says: "Fishing rod",
      words: "fishing fish angling",
      outline:
        "M4 11h1M8 15a2 2 0 0 1-4 0V3a1 1 0 0 1 1-1h.5C14 2 20 9 20 18v4M16 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    whistle: {
      says: "Whistle",
      words: "referee coach",
      outline: "M10 6v4M21 6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.675A7 7 0 1 1 9 6z",
    },
    medal: {
      says: "Medal",
      words: "award prize marathon winner",
      outline:
        "M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15M11 12 5.12 2.2M0 0m13 12 5.88-9.8M8 7h8M7 17a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 18v-2h-.5",
    },
    trophy: {
      says: "Trophy",
      words: "cup award prize competition tournament winner goals",
      outline:
        "M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3M4 22h16M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1zM6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3",
    },
    "gamepad-2": {
      says: "Game controller",
      words: "game gaming video playstation xbox nintendo",
      outline:
        "M6 11L10 11M8 9L8 13M15 12L15.01 12M18 10L18.01 10M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5",
    },
    dices: {
      says: "Dice",
      words: "game board",
      outline:
        "M4 10h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM0 0m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6M6 18h.01M10 14h.01M15 6h.01M18 9h.01",
    },
    "playing-cards": {
      says: "Playing cards",
      words: "card game poker bridge",
      outline:
        "M14.832 8.445a1 1 0 0 0-1.589-.098l-2.075 3.098a1 1 0 0 0 0 1.11l2 3a1 1 0 0 0 1.664 0l2-3a1 1 0 0 0 0-1.11zM0 0m7.18 20.827-5-11a2 2 0 0 1 .993-2.647L7 5.44M9 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z",
    },
    "chess-knight": {
      says: "Chess knight",
      words: "chess",
      outline:
        "M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM16.5 18c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 5l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456M0 0m15 5 1.425-1.425M0 0m17 8 1.53-1.53M9.713 12.185 7 18",
    },
    puzzle: {
      says: "Jigsaw",
      words: "puzzle hobby game",
      outline:
        "M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z",
    },
    "toy-brick": {
      says: "Toy brick",
      words: "toy lego kids play playroom",
      outline:
        "M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10a1 1 0 0 1 1 -1zM10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3",
    },
  },
  "Music, films and books": {
    music: {
      says: "Music",
      words: "song carol choir concert rehearsal playlist band dance record",
      outline:
        "M9 18V5l12-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    guitar: {
      says: "Guitar",
      words: "band music",
      outline:
        "M0 0m11.9 12.1 4.514-4.514M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4zM0 0m6 16 2 2M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z",
    },
    piano: {
      says: "Piano",
      words: "keyboard tuner music",
      outline:
        "M10 13v4M14 13v4M18 13v4M2 13h20M22 11.5A3.5 3.5 0 0 0 18.5 8a3.52 3.52 0 0 1-3.173-2A7 7 0 0 0 2 9v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2zM6 13v4",
    },
    drum: {
      says: "Drum",
      words: "band music",
      outline:
        "M0 0m2 2 8 8M0 0m22 2-8 8M2 9a10 5 0 1 0 20 0a10 5 0 1 0 -20 0M7 13.4v7.9M12 14v8M17 13.4v7.9M2 9v8a10 5 0 0 0 20 0V9",
    },
    mic: {
      says: "Microphone",
      words: "sing singing choir karaoke podcast carol",
      outline:
        "M12 19v3M19 10v2a7 7 0 0 1-14 0v-2M12 2h0a3 3 0 0 1 3 3v7a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3v-7a3 3 0 0 1 3 -3z",
    },
    headphones: {
      says: "Headphones",
      words: "podcast playlist audiobook music",
      outline:
        "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3",
    },
    speaker: {
      says: "Speaker",
      words: "sound stereo music",
      outline:
        "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM12 6h.01M8 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 14h.01",
    },
    radio: {
      says: "Radio",
      words: "broadcast signal music",
      outline:
        "M16.247 7.761a6 6 0 0 1 0 8.478M19.075 4.933a10 10 0 0 1 0 14.134M4.925 19.067a10 10 0 0 1 0-14.134M7.753 16.239a6 6 0 0 1 0-8.478M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    turntable: {
      says: "Record player",
      words: "record vinyl turntable music",
      outline:
        "M10 12.01h.01M18 8v4a8 8 0 0 1-1.07 4M6 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z",
    },
    tv: {
      says: "TV",
      words: "television netflix series show streaming watch",
      outline:
        "M0 0m17 2-5 5-5-5M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2z",
    },
    film: {
      says: "Film",
      words: "movie movies cinema",
      outline:
        "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4",
    },
    clapperboard: {
      says: "Clapperboard",
      words: "film movie movies",
      outline:
        "M0 0m12.296 3.464 3.02 3.956M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3zM3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM0 0m6.18 5.276 3.1 3.899",
    },
    popcorn: {
      says: "Popcorn",
      words: "film movie movies cinema snack",
      outline:
        "M18 8a2 2 0 0 0 0-4 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0 0 4M10 22 9 8M0 0m14 22 1-14M20 8c.5 0 .9.4.8 1l-2.6 12c-.1.5-.7 1-1.2 1H7c-.6 0-1.1-.4-1.2-1L3.2 9c-.1-.6.3-1 .8-1Z",
    },
    theater: {
      says: "Theatre",
      words: "theater play stage ballet opera panto",
      outline:
        "M2 10s3-3 3-8M22 10s-3-3-3-8M10 2c0 4.4-3.6 8-8 8M14 2c0 4.4 3.6 8 8 8M2 10s2 2 2 5M22 10s-2 2-2 5M8 15h8M2 22v-1a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1M14 22v-1a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1",
    },
    ticket: {
      says: "Ticket",
      words: "event concert cinema festival",
      outline:
        "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2",
    },
    camera: {
      says: "Camera",
      words: "photo photograph photography picture album",
      outline:
        "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3zM9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    palette: {
      says: "Palette",
      words: "art paint painting colour draw drawing craft",
      outline:
        "M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8zM13 6.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M17 10.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M6 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M8 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0",
    },
    origami: {
      says: "Origami",
      words: "craft paper",
      outline:
        "M12 12V4a1 1 0 0 1 1-1h6.297a1 1 0 0 1 .651 1.759l-4.696 4.025M0 0m12 21-7.414-7.414A2 2 0 0 1 4 12.172V6.415a1.002 1.002 0 0 1 1.707-.707L20 20.009M0 0m12.214 3.381 8.414 14.966a1 1 0 0 1-.167 1.199l-1.168 1.163a1 1 0 0 1-.706.291H6.351a1 1 0 0 1-.625-.219L3.25 18.8a1 1 0 0 1 .631-1.781l4.165.027",
    },
    telescope: {
      says: "Telescope",
      words: "stars astronomy space",
      outline:
        "M0 0m10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44M0 0m13.56 11.747 4.332-.924M0 0m16 21-3.105-6.21M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455zM0 0m6.158 8.633 1.114 4.456M0 0m8 21 3.105-6.21M10 13a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    "book-open": {
      says: "Open book",
      words: "book read reading story recipe manual study diary",
      outline:
        "M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
    },
    library: {
      says: "Books",
      words: "library read reading bookshelf",
      outline: "M0 0m16 6 4 14M12 6v14M8 8v12M4 4v16",
    },
    newspaper: {
      says: "Newspaper",
      words: "news magazine article",
      outline:
        "M15 18h-5M18 14h-8M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2M11 6h6a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z",
    },
  },
  "People and celebrations": {
    heart: {
      says: "Heart",
      words: "love date valentine wedding anniversary favourite",
      outline:
        "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
    },
    baby: {
      says: "Baby",
      words: "newborn nursery nappy pregnancy childcare",
      outline:
        "M9 12h.01M15 12h.01M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1",
    },
    "persons-holding-hands": {
      says: "Holding hands",
      words: "family parents couple date kids children together",
      outline:
        "M0 0m10 21-.578-1.734A26.6 26.6 0 0 0 7 14a26.6 26.6 0 0 0-2.422 5.266L4 21M17 8v6M2 13s2.415-5 5-5 5 5 5 5 2.415-5 5-5 5 5 5 5M0 0m20 21-.578-1.734A26.6 26.6 0 0 0 17 14a26.6 26.6 0 0 0-2.422 5.266L14 21M7 8v6M16 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M6 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
    users: {
      says: "People",
      words: "family friend guest visitors parents babysitter sitter group team neighbours",
      outline:
        "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.128a4 4 0 0 1 0 7.744M22 21v-2a4 4 0 0 0-3-3.87M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    },
    handshake: {
      says: "Handshake",
      words: "meeting agreement contract deal",
      outline:
        "M0 0m11 17 2 2a1 1 0 1 0 3-3M0 0m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4M0 0m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8",
    },
    "hand-heart": {
      says: "Hand with a heart",
      words: "charity donate donation volunteer volunteering care thanks",
      outline:
        "M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16M0 0m14.45 13.39 5.05-4.694C20.196 8 21 6.85 21 5.75a2.75 2.75 0 0 0-4.797-1.837.276.276 0 0 1-.406 0A2.75 2.75 0 0 0 11 5.75c0 1.2.802 2.248 1.5 2.946L16 11.95M0 0m2 15 6 6M0 0m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a1 1 0 0 0-2.75-2.91",
    },
    "face-slightly-smiling": {
      says: "Smile",
      words: "happy happiness fun mood",
      outline:
        "M15 10V9M16.472 15a6 6 0 0 1-8.943 0M9 10V9M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    },
    gift: {
      says: "Gift",
      words: "present birthday christmas xmas wrapping wish",
      outline:
        "M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1zM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5",
    },
    "party-popper": {
      says: "Party popper",
      words: "party celebration celebrate birthday wedding confetti anniversary",
      outline:
        "M10 2.015a3 3 0 0 1 .836 3.216M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2M15 2h.01M21 16h.01M22 11.764a3 3 0 0 0-4.246.247M22 7h.01M3.828 15.828 8.13 20.13M0 0m5.46 11.462 7.001 7M6 3h.01M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z",
    },
    balloon: {
      says: "Balloon",
      words: "birthday party",
      outline:
        "M12 16v1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v1M12 6a2 2 0 0 1 2 2M18 8c0 4-3.5 8-6 8s-6-4-6-8a6 6 0 0 1 12 0",
    },
    bell: {
      says: "Bell",
      words: "reminder alarm notice",
      outline:
        "M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326",
    },
    crown: {
      says: "Crown",
      words: "king queen princess royal",
      outline:
        "M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294zM5 21h14",
    },
    "candy-cane": {
      says: "Candy cane",
      words: "christmas xmas sweets",
      outline:
        "M0 0m10.8 5 2.111 4.223M17.75 7 15 2.1M0 0m4.874 14.647 2.12 4.24M5.7 21a2 2 0 0 1-3.5-2l8.6-14a6 6 0 0 1 10.4 6 2 2 0 1 1-3.464-2 2 2 0 1 0-3.464-2zM0 0m7.906 9.712 2.005 4.411",
    },
    ghost: {
      says: "Ghost",
      words: "halloween costume spooky",
      outline:
        "M15 10v1M7.528 20.472a1.6 1.6 0 0 1 2.277 0l1.057 1.056a1.6 1.6 0 0 0 2.276 0l1.057-1.056a1.6 1.6 0 0 1 2.277 0l1.114 1.114a1.4 1.4 0 0 0 2.414-1V10a8 8 0 0 0-16 0v10.586a1.4 1.4 0 0 0 2.414 1zM9 10v1",
    },
    church: {
      says: "Church",
      words: "wedding christening funeral mass",
      outline:
        "M10 9h4M12 7v5M14 21v-3a2 2 0 0 0-4 0v3M0 0m18 9 3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14",
    },
    mosque: {
      says: "Mosque",
      words: "ramadan eid prayer",
      outline:
        "M12.268 2a2 2 0 0 0 3.465 2M14 5v3M16 22v-3a2 2 0 0 0-4 0v3M21 13c-.662-1.497-1.666-2.753-2.9-3.63C16.825 8.47 15.422 8 14 8s-2.826.47-4.1 1.37C8.668 10.248 7.663 11.504 7 13zM3 9h4M7 22V6a5 5 0 0 0-2-4 5 5 0 0 0-2 4v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",
    },
    rocket: {
      says: "Rocket",
      words: "launch space project goals",
      outline:
        "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05",
    },
    sparkles: {
      says: "Sparkles",
      words: "new magic wish",
      outline:
        "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594zM20 2v4M22 4h-4M2 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
  },
  "Health and care": {
    stethoscope: {
      says: "Stethoscope",
      words: "doctor gp checkup health appointment clinic",
      outline:
        "M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1M8 15a6 6 0 0 0 12 0v-3M18 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    pill: {
      says: "Pill",
      words: "medicine medication prescription pharmacy tablets",
      outline:
        "M0 0m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7M0 0m8.5 8.5 7 7",
    },
    "pill-bottle": {
      says: "Pill bottle",
      words: "medicine medication vitamins prescription pharmacy",
      outline:
        "M18 11h-4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h4M6 7v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7M5 2h14a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z",
    },
    syringe: {
      says: "Syringe",
      words: "vaccine vaccination injection jab blood",
      outline:
        "M0 0m18 2 4 4M0 0m17 7 3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5M0 0m9 11 4 4M0 0m5 19-3 3M0 0m14 4 6 6",
    },
    bandage: {
      says: "Plaster",
      words: "bandage injury aid wound",
      outline:
        "M10 10.01h.01M10 14.01h.01M14 10.01h.01M14 14.01h.01M18 6v12M6 6v12M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z",
    },
    "heart-pulse": {
      says: "Heartbeat",
      words: "health heart fitness cardio",
      outline:
        "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27",
    },
    hospital: {
      says: "Hospital",
      words: "doctor surgery operation emergency clinic",
      outline:
        "M12 7v4M14 21v-3a2 2 0 0 0-4 0v3M14 9h-4M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16",
    },
    ambulance: {
      says: "Ambulance",
      words: "emergency accident",
      outline:
        "M10 10H6M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14M8 8v4M9 18h6M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    toothbrush: {
      says: "Toothbrush",
      words: "dentist teeth tooth hygienist orthodontist braces",
      outline:
        "M15 11c-2 2-4 2-6 4l-7 7M0 0m22 4-7.414 7.414-2-2A2 2 0 0 1 14 6c0-.512.196-1.024.586-1.414A2 2 0 0 1 16 4a2 2 0 0 1 3.262-1.552l2.152 2.138",
    },
    glasses: {
      says: "Glasses",
      words: "optician eye spectacles sight",
      outline:
        "M2 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M14 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2M2.5 13 5 7c.7-1.3 1.4-2 3-2M21.5 13 19 7c-.7-1.3-1.5-2-3-2",
    },
    ear: {
      says: "Ear",
      words: "hearing",
      outline:
        "M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4",
    },
    eye: {
      says: "Eye",
      words: "optician sight",
      outline:
        "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    },
    brain: {
      says: "Brain",
      words: "therapy therapist mental mind psychologist memory",
      outline:
        "M12 18V5M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294M17.996 5.125a4 4 0 0 1 2.526 5.77M18 18a4 4 0 0 0 2-7.465M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517M6 18a4 4 0 0 1-2-7.465M6.004 5.125a4 4 0 0 0-2.526 5.77",
    },
    "tube-lotion": {
      says: "Lotion",
      words: "moisturiser sunscreen skin skincare toothpaste",
      outline:
        "M15 18v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3M17 2a2 2 0 0 1 1.6 3.2A8 8 0 0 0 17 10v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-6a8 8 0 0 0-1.6-4.8A2 2 0 0 1 7 2zM7 10a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0",
    },
    "perfume-bottle": {
      says: "Perfume",
      words: "beauty scent cosmetics",
      outline:
        "M5 22h6.072M15 5c8-1 8.328 7.676 5 9.536M15.802 10.308C14.776 9.465 14 8.496 14 7M2 2h.01M2 7h.01M5 4.5h.01M8.127 22A8 8 0 0 1 4 15a3 3 0 0 1 .879-2.121C6.879 10.879 10 10 10 7M14 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M10 2h4a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z",
    },
    weight: {
      says: "Weight",
      words: "diet scales weigh kilos",
      outline:
        "M9 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z",
    },
    "person-wheelchair": {
      says: "Wheelchair",
      words: "accessible accessibility disability mobility",
      outline:
        "M5 13a5 5 0 0 0 8 6M9 11h4M9 8v6a1 1 0 0 0 1 1h5.256a1 1 0 0 1 .958.713l1.072 3.574a1 1 0 0 0 .958.713H19M8 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
    "person-walking-cane": {
      says: "Walking stick",
      words: "elderly cane",
      outline:
        "M0 0m12 21-1.796-5.069a2 2 0 0 0-.693-.937l-1.56-1.16a1 1 0 0 1-.4-.893L8 8M0 0m21 21-6-9h-1.392a2 2 0 0 1-1.696-.94l-1.325-2.12A2 2 0 0 0 8.893 8H7.385a2 2 0 0 0-.743.143l-1.436.575a2 2 0 0 0-1.046.962L3 12M0 0m3 21 2.035-1.645a2 2 0 0 0 .696-1.122l.384-1.733M8 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    },
  },
  "School and work": {
    "graduation-cap": {
      says: "Graduation cap",
      words: "graduation school university college course study exam degree lesson",
      outline:
        "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5",
    },
    school: {
      says: "School",
      words: "teacher parents class kindergarten",
      outline:
        "M14 21v-3a2 2 0 0 0-4 0v3M18 4.933V21M0 0m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6M0 0m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11M6 4.933V21M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    pencil: {
      says: "Pencil",
      words: "homework writing write draw drawing notes",
      outline:
        "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM0 0m15 5 4 4",
    },
    "pencil-ruler": {
      says: "Pencil and ruler",
      words: "design plans architect homework stationery",
      outline:
        "M13 7 8.7 2.7a2.41 2.41 0 0 0-3.4 0L2.7 5.3a2.41 2.41 0 0 0 0 3.4L7 13M0 0m8 6 2-2M0 0m18 16 2-2M0 0m17 11 4.3 4.3c.94.94.94 2.46 0 3.4l-2.6 2.6c-.94.94-2.46.94-3.4 0L11 17M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM0 0m15 5 4 4",
    },
    notebook: {
      says: "Notebook",
      words: "notes journal diary log",
      outline:
        "M2 6h4M2 10h4M2 14h4M2 18h4M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM16 2v20",
    },
    book: {
      says: "Book",
      words: "read reading homework",
      outline:
        "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
    },
    microscope: {
      says: "Microscope",
      words: "science biology lab",
      outline:
        "M6 18h8M3 22h18M14 22a7 7 0 1 0 0-14h-1M9 14h2M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2ZM12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3",
    },
    "flask-conical": {
      says: "Flask",
      words: "science chemistry experiment lab",
      outline:
        "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2M6.453 15h11.094M8.5 2h7",
    },
    atom: {
      says: "Atom",
      words: "science physics",
      outline:
        "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5",
    },
    languages: {
      says: "Languages",
      words: "language translation spanish french german italian english",
      outline: "M0 0m5 8 6 6M0 0m4 14 6-6 2-3M2 5h12M7 2h1M0 0m22 22-5-10-5 10M14 18h6",
    },
    presentation: {
      says: "Presentation",
      words: "meeting slides talk lecture workshop",
      outline: "M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M0 0m7 21 5-5 5 5",
    },
    briefcase: {
      says: "Briefcase",
      words: "work job office business career interview client",
      outline:
        "M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z",
    },
    laptop: {
      says: "Laptop",
      words: "computer work remote",
      outline:
        "M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2zM20.054 15.987H3.946",
    },
    printer: {
      says: "Printer",
      words: "print scan ink",
      outline:
        "M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6M7 14h10a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z",
    },
    phone: {
      says: "Phone",
      words: "call telephone ring numbers",
      outline:
        "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z",
    },
    smartphone: {
      says: "Mobile",
      words: "phone smartphone app contract",
      outline:
        "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM12 18h.01",
    },
    mail: {
      says: "Envelope",
      words: "email mail letter invitation reply post",
      outline:
        "M0 0m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z",
    },
    "message-circle": {
      says: "Speech bubble",
      words: "message chat conversation talk",
      outline:
        "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",
    },
    folder: {
      says: "Folder",
      words: "document file paperwork admin",
      outline:
        "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
    },
    paperclip: {
      says: "Paperclip",
      words: "attachment paperwork",
      outline:
        "M0 0m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551",
    },
    stamp: {
      says: "Stamp",
      words: "post postcard letters",
      outline:
        "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1zM5 22h14",
    },
    signature: {
      says: "Signature",
      words: "sign contract will",
      outline:
        "M0 0m21 17-2.156-1.868A.5.5 0 0 0 18 15.5v.5a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1c0-2.545-3.991-3.97-8.5-4a1 1 0 0 0 0 5c4.153 0 4.745-11.295 5.708-13.5a2.5 2.5 0 1 1 3.31 3.284M3 21h18",
    },
    gavel: {
      says: "Gavel",
      words: "law legal lawyer court auction solicitor",
      outline:
        "M0 0m14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381M0 0m16 16 6-6M0 0m21.5 10.5-8-8M0 0m8 8 6-6M0 0m8.5 7.5 8 8",
    },
    "id-card": {
      says: "ID card",
      words: "id card passport licence license visa identity membership renewal",
      outline:
        "M13 19a4 4 0 0 0-8 0M16 10h2M16 14h2M6 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z",
    },
    wifi: {
      says: "Wi-Fi",
      words: "wifi internet broadband network router",
      outline:
        "M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.859a10 10 0 0 1 14 0M8.5 16.429a5 5 0 0 1 7 0",
    },
  },
  Signs: {
    star: {
      says: "Star",
      words: "favourite important wish",
      outline:
        "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
    },
    bookmark: {
      says: "Bookmark",
      words: "saved later read",
      outline:
        "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z",
    },
    flag: {
      says: "Flag",
      words: "goal milestone country finish",
      outline:
        "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528",
    },
    pin: {
      says: "Pin",
      words: "pinned important",
      outline:
        "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",
    },
    clock: {
      says: "Clock",
      words: "time schedule routine hours",
      outline: "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 6v6l4 2",
    },
    "alarm-clock": {
      says: "Alarm clock",
      words: "alarm wake morning early",
      outline:
        "M4 13a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M12 9v4l2 2M5 3 2 6M0 0m22 6-3-3M6.38 18.7 4 21M17.64 18.67 20 21",
    },
    hourglass: {
      says: "Hourglass",
      words: "waiting deadline countdown later",
      outline:
        "M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2",
    },
    target: {
      says: "Target",
      words: "goal aim focus",
      outline:
        "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    },
    zap: {
      says: "Lightning",
      words: "electricity electric energy power quick urgent",
      outline:
        "M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z",
    },
    shield: {
      says: "Shield",
      words: "insurance security protection safety warranty",
      outline:
        "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
    },
    lock: {
      says: "Lock",
      words: "password security private secret safe",
      outline:
        "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2zM7 11V7a5 5 0 0 1 10 0v4",
    },
    "triangle-exclamation-point": {
      says: "Warning",
      words: "important urgent danger careful problem",
      outline:
        "M0 0m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01",
    },
    infinity: {
      says: "Infinity",
      words: "forever always",
      outline: "M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8",
    },
  },
} satisfies Record<string, Record<string, Drawn>>;

type Groups = typeof iconGroups;

/** A picture people can pick for an item or a space. */
export type ItemIcon = { [Group in keyof Groups]: keyof Groups[Group] }[keyof Groups];

/** Every icon people can pick, by its name, in the order they're picked from. */
export const itemIcons = Object.assign({}, ...Object.values(iconGroups)) as Record<ItemIcon, Drawn>;
