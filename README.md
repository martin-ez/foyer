# Foyer

A household planner for tasks, calendar and notes that feels like paper.

## How we got here

To keep our house on track, we make use of a suite of amazing apps: Todoist, Google Calendar, Notion, and GoodNotes. They are all good at what they do, but they are disconnected, and more importantly, it constantly feels like work.

Foyer is my attempt to create an intuitive bridge that brings these useful blocks together, making it feel tangible and fun to use. It is very opinionated and tailored to how we want to organize our household, and it is far from a complete replacement for those tools.

## Embrace the mess

The underlying idea of Foyer is to embrace the mess of a household planner: a hub is where everyone can grab a marker and scribble, while still holding important information for everyone.

This gives us the building blocks of Foyer:

- **Items** are everything you put in Foyer. A task, an event and a note are the same thing, with a box to tick, a date or a time set on it when it needs one.
- **Documents** are what's inside an item: text, headings, pictures and other items, in the order you want. You can open any item and write in it.
- **Spaces** are the container where your items live. They can be private for projects, or shared to hold household things.

Using these building blocks, Foyer can build a couple of useful views:

- **Today**. What there is to do and where to be today, from every space you see.
- **Calendar**. Everything with a date, by day, week and month, in step with Google Calendar.
- **Inbox**. Quickly capture what needs to get done, and sort it into a space later.
- **Budget**. A monthly view of income, bills and budgets.

## Getting started

Run `./scripts/setup.sh` to install pnpm if it's missing, then the dependencies, which include the Node version the project runs on. Copy `apps/server/.dev.vars.example` to `apps/server/.dev.vars` and fill it in. Then run each of these in its own terminal:

- `pnpm --filter @foyer/server dev`, the backend;
- `pnpm --filter @foyer/client web`, the web app's development server.

Open the web app at `http://localhost:8787`. To sign in without Google, open `http://localhost:8787/auth/dev?email=you@example.com` with an email from `HOUSEHOLD_MEMBERS` in `.dev.vars`.

## Learn more

- [Development](docs/development.md): how the code is organised, its commands and tests, and signing in locally.
- [Deploying](docs/deploying.md): how changes reach the household, the secrets it needs, and previewing a branch.
- [Installing](docs/installing.md): putting Foyer on the household's iPad, phones and computers, and keeping the iPad app signed.
- [Capturing from a Shortcut](docs/capturing-from-a-shortcut.md): adding tasks to your Inbox from an iPhone's Action Button or a widget.
- [Adding Foyer to Claude](docs/adding-foyer-to-claude.md): asking Claude about your household, and having it plan and write, from the web, a phone or a computer.
- [Release checks](docs/release-checks.md): the checks to run by hand, on real phones, a real iPad and with real Google accounts.
- [Decisions](decisions/): how Foyer is built and why, one question per file.

## Licence

Foyer is under the [MIT licence](LICENSE).
