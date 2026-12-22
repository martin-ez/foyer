import { Fragment, type ReactNode, use } from "react";
import { stylesFrom } from "../design/design";
import { MoreInside } from "../design/marks";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { Facts, FactsButton } from "../frame/facts";
import { PageTrailContext, useFrame } from "../frame/frame-context";
import { ItemRow, SpaceRow } from "../frame/item-row";
import { messages } from "../frame/messages";
import { PageLink } from "../frame/page-link";
import { ItemPage, PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import {
  dayWords,
  detailsOf,
  itemOf,
  markOf,
  spaceOf,
  startsEmpty,
  tick,
  useTickedBy,
} from "./household";
import { contents, type Item, items, type Line, onToday, spaces, today } from "./pages";
import { TryThings } from "./try-things";

/** A made-up page, so the look and the moves can be judged before real documents exist. */
export function MadeUpPage({ id }: { id: string }) {
  const item = itemOf(id);
  if (item) return <OneItem item={item} />;
  if (id === "today") return <Today />;
  if (id === "calendar") return <Calendar />;
  return <Place id={id} />;
}

/** An item that search found, with where it is. */
export function FoundRow({ id, onOpen }: { id: string; onOpen: () => void }) {
  const item = itemOf(id);
  if (item) return <Row item={item} list="mixed" onOpen={onOpen} />;
  const space = spaces.find((each) => each.id === id);
  if (!space) return null;
  const { name, hue, mine } = space;
  return <SpaceRow name={name} hue={hue} says={mine ? "Only you" : "Shared"} onOpen={onOpen} />;
}

function Today() {
  const empty = useStore(startsEmpty);
  return (
    <PlacePage seed="today" name="Today" hue="today" beside="Monday 21 December">
      {empty ? (
        <EmptyPlace place="today" />
      ) : (
        onToday.map((id) => <RowOf key={id} id={id} list="today" />)
      )}
    </PlacePage>
  );
}

function Calendar() {
  const days = [...new Set(items.flatMap(({ day }) => (day && day >= today ? [day] : [])))].sort();
  return (
    <PlacePage seed="cal" name="December" hue="calendar">
      {days.map((day) => (
        <Fragment key={day}>
          <Heading kind="smallHeading" words={dayWords(day)} />
          {items
            .filter((item) => item.day === day)
            .map((item) => (
              <RowOf key={item.id} id={item.id} list="today" />
            ))}
        </Fragment>
      ))}
    </PlacePage>
  );
}

function Place({ id }: { id: string }) {
  const { library } = useFrame();
  const facts = library.factsOf(id);
  const empty = useStore(startsEmpty);
  if (!facts) return null;
  return (
    <PlacePage seed={facts.seed} name={facts.name} hue={facts.hue}>
      {empty && (id === "inbox" || id === "budget") ? (
        <EmptyPlace place={id} />
      ) : (
        <Contents id={id} />
      )}
    </PlacePage>
  );
}

function OneItem({ item }: { item: Item }) {
  const { places } = useFrame();
  const tickedBy = useTickedBy(item.id);
  const space = spaceOf(item);
  return (
    <ItemPage
      id={item.id}
      name={item.name}
      hue={space.hue}
      mark={markOf(item)}
      {...(tickedBy ? { tickedBy } : {})}
      {...(item.task ? { onTick: () => tick(item.id) } : {})}
      facts={
        <Facts>
          <FactsButton onPress={() => messages.say("Changing dates isn’t built yet")}>
            {whenWords(item)}
          </FactsButton>
          <Words kind="facts">in</Words>
          <FactsButton
            tab={space.hue}
            onPress={() => places.goTo([{ id: space.id, way: "place" }])}
          >
            {space.name}
          </FactsButton>
        </Facts>
      }
    >
      {item.id === "try" ? <TryThings /> : <Contents id={item.id} />}
    </ItemPage>
  );
}

function whenWords({ day, time }: Item): string {
  if (day === undefined) return "Add a date";
  return [dayWords(day), time].filter(Boolean).join(", ");
}

function Contents({ id }: { id: string }) {
  const lines = contents[id];
  const styles = useStyles();
  if (!lines) {
    return (
      <Words kind="text" tone="faint" style={styles.text}>
        Write anything here
      </Words>
    );
  }
  return lines.map((line, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: made-up lines never move.
    <LineOf key={index} line={line} />
  ));
}

function LineOf({ line }: { line: Line }) {
  const styles = useStyles();
  switch (line.kind) {
    case "item":
      return <RowOf id={line.id} list="own" />;
    case "link":
      return <RowOf id={line.id} list="mixed" way="link" />;
    case "text":
      return (
        <Words kind="text" tone="ink" style={styles.text}>
          {withLinks(line.words)}
        </Words>
      );
    default:
      return <Heading kind={line.kind} words={line.words} />;
  }
}

function withLinks(words: string): ReactNode[] {
  return words.split(/(\[.+?\]\(.+?\))/).map((part) => {
    const [, name, id] = part.match(/^\[(.+)\]\((.+)\)$/) ?? [];
    return name && id ? (
      <PageLink key={id} id={id}>
        {name}
      </PageLink>
    ) : (
      part
    );
  });
}

function Heading({ kind, words }: { kind: "heading" | "smallHeading"; words: string }) {
  const styles = useStyles();
  return (
    <Words
      kind={kind}
      role="heading"
      aria-level={kind === "heading" ? 2 : 3}
      style={styles.heading}
    >
      {words}
    </Words>
  );
}

type List = Parameters<typeof detailsOf>[1];

function RowOf({ id, list, way }: { id: string; list: List; way?: "row" | "link" }) {
  const item = itemOf(id);
  const trail = use(PageTrailContext);
  if (!item) return null;
  const opened = trail.some((step) => step.id === id);
  return <Row item={item} list={list} {...(way && !opened ? { way } : {})} />;
}

function Row({
  item,
  list,
  way = "row",
  onOpen,
}: {
  item: Item;
  list: List;
  way?: "row" | "link";
  onOpen?: () => void;
}) {
  const tickedBy = useTickedBy(item.id);
  return (
    <ItemRow
      id={item.id}
      name={item.name}
      hue={spaceOf(item).hue}
      mark={markOf(item)}
      way={way}
      details={detailsOf(item, list)}
      {...(tickedBy ? { tickedBy } : {})}
      {...(item.task ? { onTick: () => tick(item.id) } : {})}
      {...(onOpen ? { onOpen } : {})}
      aside={
        item.amount ? (
          <Words kind="amount">{item.amount}</Words>
        ) : contents[item.id] ? (
          <MoreInside />
        ) : null
      }
    />
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  text: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  heading: {
    paddingTop: spacing.heading,
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
}));
