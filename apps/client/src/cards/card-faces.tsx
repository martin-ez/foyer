import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StyleSheet, Text, View } from "react-native";
import { cardInitialStyle, textState } from "../design/styles";
import { boxShadow, cards, cardTextStyle, colours, lines, radii } from "../design/tokens";
import { describeMonth } from "../page/calendar-date";
import { initialOf, memberColour } from "../people/members";
import { spaceCoverColour } from "../spaces/space-colours";
import { type CardContents, type CardItem, clockTime } from "./card-contents";

type Members = readonly { id: string; name: string }[];

/** What a card shows, drawn on its paper `scale` times as wide as `cards.width`: a ringed
 *  planner for Today, a wall calendar for the Calendar, a pad for the Inbox, and a notebook in its
 *  colour for a space. Screen readers skip it, so the card must be named on what holds it. */
export function CardFace({
  contents,
  members,
  scale,
}: {
  contents: CardContents;
  members: Members;
  scale: number;
}) {
  const at = (value: number) => value * scale;
  switch (contents.kind) {
    case "today":
      return <TodayFace contents={contents} at={at} scale={scale} />;
    case "calendar":
      return <CalendarFace contents={contents} at={at} scale={scale} />;
    case "inbox":
      return <InboxFace contents={contents} members={members} at={at} scale={scale} />;
    case "space":
      return <SpaceFace contents={contents} members={members} at={at} scale={scale} />;
  }
}

/** The paper colour of a card, and the colour around its chips. */
export function paperOf(contents: CardContents): string {
  switch (contents.kind) {
    case "inbox":
      return colours.sticker;
    case "space":
      return spaceCoverColour(contents.space.colour);
    default:
      return colours.page;
  }
}

type Measure = (value: number) => number;

function TodayFace({
  contents,
  at,
  scale,
}: {
  contents: Extract<CardContents, { kind: "today" }>;
  at: Measure;
  scale: number;
}) {
  const { rings, inset, top, gap, date, dateGap, taskGap, tasks } = cards.today;
  const { event } = contents;
  return (
    <View aria-hidden style={styles.fill}>
      {Array.from({ length: rings.count }, (_, ring) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: the rings never move.
          key={ring}
          style={[
            styles.dot,
            {
              top: at(rings.top),
              left: at(rings.first + ring * rings.step),
              width: at(rings.size),
              height: at(rings.size),
              backgroundColor: colours.strong,
              opacity: rings.opacity,
            },
          ]}
        />
      ))}
      <View
        style={[styles.column, { left: at(inset), right: at(inset), top: at(top), gap: at(gap) }]}
      >
        <View style={[styles.row, { gap: at(dateGap) }]}>
          <View
            style={[
              styles.circle,
              { width: at(date), height: at(date), backgroundColor: colours.red },
            ]}
          >
            <Text style={cardTextStyle(cards.text.date, scale)}>{dayNumber(contents.date)}</Text>
          </View>
          <View style={styles.shrink}>
            <Text style={cardTextStyle(cards.text.title, scale)} numberOfLines={1}>
              Today
            </Text>
            <Text style={cardTextStyle(cards.text.detail, scale)} numberOfLines={1}>
              {describeDate(contents.date)}
            </Text>
          </View>
        </View>
        {event ? (
          <Text style={cardTextStyle(cards.text.event, scale)} numberOfLines={1}>
            <Text style={textState.chosen}>
              {event.startsAt === null ? "All day" : clockTime(event.startsAt)}
            </Text>{" "}
            {event.title}
          </Text>
        ) : null}
        <View style={{ gap: at(taskGap) }}>
          {contents.tasks.slice(0, tasks).map((task) => (
            <ItemLine key={task.id} item={task} at={at} scale={scale} />
          ))}
        </View>
      </View>
    </View>
  );
}

function CalendarFace({
  contents,
  at,
  scale,
}: {
  contents: Extract<CardContents, { kind: "calendar" }>;
  at: Measure;
  scale: number;
}) {
  const { band, hole, holeShadow, inset, top, gap, titleGap, day, today, dot, dotGap } =
    cards.calendar;
  const column = at(cards.width - 2 * inset) / 7;
  const weekdays = contents.days.slice(0, 7).map(({ date }) => weekdayInitial(date));
  return (
    <View aria-hidden style={styles.fill}>
      <View style={[styles.band, { height: at(band), backgroundColor: colours.binding }]} />
      <View
        style={[
          styles.dot,
          {
            top: at(hole.top),
            left: (at(cards.width) - at(hole.size)) / 2,
            width: at(hole.size),
            height: at(hole.size),
            backgroundColor: colours.surface,
            boxShadow: boxShadow(holeShadow),
          },
        ]}
      />
      <View
        style={[styles.column, { left: at(inset), right: at(inset), top: at(top), gap: at(gap) }]}
      >
        <View style={[styles.baseline, { gap: at(titleGap) }]}>
          <Text style={cardTextStyle(cards.text.title, scale)}>Calendar</Text>
          <Text style={[cardTextStyle(cards.text.detail, scale), styles.shrink]} numberOfLines={1}>
            {describeMonth(contents.month)}
          </Text>
        </View>
        <View style={styles.wrap}>
          {weekdays.map((weekday, index) => (
            <Text
              // biome-ignore lint/suspicious/noArrayIndexKey: the weekdays never move.
              key={index}
              style={[cardTextStyle(cards.text.weekday, scale), styles.centred, { width: column }]}
            >
              {weekday}
            </Text>
          ))}
          {contents.days.map((shown) => {
            const ink = shown.inMonth ? colours.faint : colours.outline;
            const number = (
              <Text
                style={[
                  cardTextStyle(cards.text.day, scale),
                  shown.today
                    ? textState.reversed
                    : shown.inMonth
                      ? null
                      : { color: colours.outline },
                ]}
              >
                {dayNumber(shown.date)}
              </Text>
            );
            return (
              <View
                key={shown.date}
                style={[styles.day, { width: column, height: at(day), gap: at(dotGap) }]}
              >
                {shown.today ? (
                  <View
                    style={[
                      styles.circle,
                      { width: at(today), height: at(today), backgroundColor: colours.red },
                    ]}
                  >
                    {number}
                  </View>
                ) : (
                  number
                )}
                <View
                  style={[
                    styles.round,
                    {
                      width: at(dot),
                      height: at(dot),
                      backgroundColor: shown.events ? ink : undefined,
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function InboxFace({
  contents,
  members,
  at,
  scale,
}: {
  contents: Extract<CardContents, { kind: "inbox" }>;
  members: Members;
  at: Measure;
  scale: number;
}) {
  const { head, headInset, headGap, chip, line, lineTop, inset } = cards.inbox;
  const rows = Array.from({ length: cards.inbox.lines }, (_, row) => contents.items[row] ?? null);
  return (
    <View aria-hidden style={styles.fill}>
      <View
        style={[
          styles.row,
          {
            height: at(head),
            paddingHorizontal: at(headInset),
            gap: at(headGap),
            backgroundColor: colours.binding,
          },
        ]}
      >
        <Text style={cardTextStyle(cards.text.pad, scale)}>Inbox</Text>
        <Text style={[cardTextStyle(cards.text.waiting, scale), styles.end]} numberOfLines={1}>
          {contents.waiting} to sort
        </Text>
        <CardChip
          memberId={contents.memberId}
          members={members}
          width={at(chip)}
          ring={colours.binding}
        />
      </View>
      <View style={{ paddingTop: at(lineTop), paddingHorizontal: at(inset) }}>
        {rows.map((item, row) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: a pad's lines never move.
            key={row}
            style={[styles.ruled, { height: at(line) }]}
          >
            {item ? <ItemLine item={item} at={at} scale={scale} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

function SpaceFace({
  contents,
  members,
  at,
  scale,
}: {
  contents: Extract<CardContents, { kind: "space" }>;
  members: Members;
  at: Measure;
  scale: number;
}) {
  const { spine, spineShadow, label, foot, chip, overlap, chips, countsOpacity } = cards.space;
  const cover = spaceCoverColour(contents.space.colour);
  return (
    <View aria-hidden style={[styles.fill, { backgroundColor: cover }]}>
      <View style={[styles.spine, { width: at(spine), backgroundColor: spineShadow }]} />
      <View
        style={[
          styles.label,
          {
            left: at(label.left),
            top: at(label.top),
            maxWidth: at(label.width),
            paddingVertical: at(label.down),
            paddingHorizontal: at(label.across),
            gap: at(label.gap),
            borderRadius: label.corner,
            backgroundColor: colours.page,
            boxShadow: boxShadow(label.shadow),
          },
        ]}
      >
        <Text style={cardTextStyle(cards.text.title, scale)} numberOfLines={2}>
          {contents.space.name}
        </Text>
        <Text style={cardTextStyle(cards.text.kind, scale)}>
          {contents.space.kind === SpaceKind.SHARED ? "Shared" : "Personal"}
        </Text>
      </View>
      <View style={[styles.chips, { left: at(foot.left), bottom: at(foot.bottom) }]}>
        {contents.seenBy.slice(0, chips).map((seer, index) => (
          <View key={seer.id} style={index > 0 ? { marginLeft: -at(overlap) } : null}>
            <CardChip memberId={seer.id} members={members} width={at(chip)} ring={cover} />
          </View>
        ))}
      </View>
      <Text
        style={[
          cardTextStyle(cards.text.counts, scale),
          styles.counts,
          { right: at(foot.right), bottom: at(foot.bottom), opacity: countsOpacity },
        ]}
      >
        {contents.open} open{"\n"}
        {contents.notes} {contents.notes === 1 ? "note" : "notes"}
      </Text>
    </View>
  );
}

function ItemLine({ item, at, scale }: { item: CardItem; at: Measure; scale: number }) {
  const { box, stroke, gap } = cards.item;
  return (
    <View style={[styles.row, { gap: at(gap) }]}>
      <View
        style={[
          item.kind === "task" ? styles.round : styles.page,
          { width: at(box), height: at(box), borderWidth: stroke, borderColor: colours.faint },
        ]}
      />
      <Text style={[cardTextStyle(cards.text.item, scale), styles.shrink]} numberOfLines={1}>
        {item.title}
      </Text>
    </View>
  );
}

function CardChip({
  memberId,
  members,
  width,
  ring,
}: {
  memberId: string;
  members: Members;
  width: number;
  ring: string;
}) {
  const name = members.find(({ id }) => id === memberId)?.name ?? "";
  return (
    <View
      style={[
        styles.circle,
        {
          width,
          height: width,
          backgroundColor: memberColour(memberId, members),
          outlineColor: ring,
          outlineWidth: lines.stroke,
          outlineStyle: "solid",
        },
      ]}
    >
      <Text style={cardInitialStyle(width)}>{initialOf(name)}</Text>
    </View>
  );
}

function dayNumber(date: string): string {
  return String(Number(date.slice(8)));
}

function dateOf(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function describeDate(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(dateOf(date));
}

function weekdayInitial(date: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "narrow" }).format(dateOf(date));
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  column: { position: "absolute" },
  row: { flexDirection: "row", alignItems: "center" },
  baseline: { flexDirection: "row", alignItems: "baseline" },
  wrap: { flexDirection: "row", flexWrap: "wrap" },
  shrink: { flexShrink: 1 },
  end: { marginLeft: "auto", flexShrink: 1 },
  centred: { textAlign: "center" },
  dot: { position: "absolute", borderRadius: radii.round },
  round: { borderRadius: radii.round },
  page: { borderRadius: radii.page },
  circle: { borderRadius: radii.round, alignItems: "center", justifyContent: "center" },
  band: { position: "absolute", left: 0, right: 0, top: 0 },
  day: { alignItems: "center", justifyContent: "center" },
  ruled: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: lines.hairline,
    borderBottomColor: colours.rule,
  },
  spine: { position: "absolute", left: 0, top: 0, bottom: 0 },
  label: { position: "absolute" },
  chips: { position: "absolute", flexDirection: "row" },
  counts: { position: "absolute", textAlign: "right" },
});
