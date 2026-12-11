import { firstDayOfWeek } from "@foyer/shared";
import { Fragment } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { CardDay } from "../cards/card-contents";
import { Writing } from "../design/pictures";
import { stuck, textState } from "../design/styles";
import { boxShadow, colours, lines, pile, radii, textStyle } from "../design/tokens";
import { addDays, monthOf } from "../page/calendar-date";
import { useInFront } from "../shell/in-front";
import type { Paper } from "./paper-pile";
import { FadingRing, TodayRing, useFirstLook } from "./today-ring";

/** What a paper's card in the pile shows: its name, the line under it, and the paper in small. */
export type PileFace =
  | { paper: "page"; line: string; stickers: number; writtenOn: boolean }
  | { paper: "week"; line: string; days: WeekDay[] }
  | { paper: "month"; line: string; weekdays: string[]; days: CardDay[] };

/** A day of the week in small: its number, whether it's today, gone by or in another month than the
 *  list's day, and how many stickers its column shows. */
export type WeekDay = {
  date: string;
  today: boolean;
  past: boolean;
  faint: boolean;
  stickers: number;
};

/** The name of each paper on its card. */
export const paperNames: Readonly<Record<Paper, string>> = {
  page: "Day page",
  week: "Week",
  month: "Month",
};

/** The days of the week `date` falls in, in small, while it's `today`, with how many tasks and
 *  events `countOn` finds on each. */
export function weekInSmall(
  date: string,
  today: string,
  countOn: (date: string) => number,
): WeekDay[] {
  const monday = firstDayOfWeek(date);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index);
    return {
      date: day,
      today: day === today,
      past: day < today,
      faint: monthOf(day) !== monthOf(date),
      stickers: countOn(day),
    };
  });
}

/** A paper's card as it lies in the pile, `width` points wide: sticker paper with its name, the
 *  line under it and the paper in small, the month hanging from its rings, today circled by hand
 *  on the week and the month. Screen readers hear its name and line from what holds it. */
export function PileCard({ face, width }: { face: PileFace; width: number }) {
  const shownOn = face.paper === "page" ? undefined : face.days.find((day) => day.today)?.date;
  const before = useFirstLook("pile", useInFront() ? (shownOn ?? null) : null);
  return (
    <View style={[styles.card, { width }]}>
      {face.paper === "month" ? <Rings /> : null}
      <Text numberOfLines={1} style={[styles.name, { top: pile.nameTop }]}>
        {paperNames[face.paper]}
      </Text>
      <Text numberOfLines={1} style={[styles.line, { top: pile.lineTop }]}>
        {face.line}
      </Text>
      <View aria-hidden style={styles.drawing}>
        {face.paper === "page" ? (
          <PageInSmall stickers={face.stickers} writtenOn={face.writtenOn} />
        ) : face.paper === "week" ? (
          <WeekDrawing days={face.days} before={before} />
        ) : (
          <MonthDrawing weekdays={face.weekdays} days={face.days} before={before} />
        )}
      </View>
    </View>
  );
}

function Rings() {
  const { count, first, apart } = pile.rings;
  return Array.from({ length: count }, (_, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a card's rings never move.
    <View key={index} style={[styles.ring, { left: first + index * apart }]} />
  ));
}

const inks = [colours.blue, colours.blue, colours.red];
const writingTurns = ["-3deg", "-3deg", "-5deg"];

function PageInSmall({ stickers, writtenOn }: { stickers: number; writtenOn: boolean }) {
  const { ruleInset, ruleTop, rule, rules, margin, sticker, writing } = pile.drawing;
  return (
    <>
      {Array.from({ length: rules }, (_, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: a small page's rules never move.
          key={index}
          style={[styles.rule, { left: ruleInset, right: 0, top: ruleTop + index * rule }]}
        />
      ))}
      <View style={[styles.margin, { left: margin }]} />
      {Array.from({ length: Math.min(stickers, 2) }, (_, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: stickers in small are all alike.
          key={index}
          style={[
            styles.sticker,
            {
              left: sticker.left,
              top: sticker.first + index * sticker.apart,
              width: sticker.width,
              height: sticker.height,
            },
          ]}
        />
      ))}
      {writtenOn
        ? inks.map((colour, index) => (
            <View
              key={writingTurns[index] + String(index)}
              style={{
                position: "absolute",
                left: writing.left + (index === 2 ? 4 : 0),
                top: writing.first + index * writing.apart,
                transform: [{ rotate: writingTurns[index] ?? "0deg" }],
              }}
            >
              <Writing
                width={writing.width - (index === 1 ? 10 : 0)}
                height={writing.height}
                colour={colour}
              />
            </View>
          ))
        : null}
    </>
  );
}

function WeekDrawing({ days, before }: { days: WeekDay[]; before: string | null }) {
  const { dayInset, day: across, today: box, todayRing, weekSticker } = pile.drawing;
  return days.map((day, index) => {
    const left = dayInset + index * across;
    const number = Number(day.date.slice(8));
    return (
      <Fragment key={day.date}>
        {index > 0 ? <View style={[styles.column, { left }]} /> : null}
        {day.today ? (
          <View style={[styles.today, { left: left + (across - box) / 2, width: box }]}>
            <Text style={[styles.weekDay, styles.inBox, styles.onToday]}>{number}</Text>
            <TodayRing
              width={todayRing.across}
              stroke={todayRing.stroke}
              drawing={before !== null}
            />
          </View>
        ) : (
          <Text
            style={[
              styles.weekDay,
              { left, width: across },
              day.faint ? styles.faint : day.past ? textState.past : null,
            ]}
          >
            {number}
          </Text>
        )}
        {day.date === before ? (
          <View style={[styles.today, { left: left + (across - box) / 2, width: box }]}>
            <FadingRing width={todayRing.across} stroke={todayRing.stroke} />
          </View>
        ) : null}
        {Array.from({ length: Math.min(day.stickers, 2) }, (_, sticker) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: stickers in small are all alike.
            key={sticker}
            style={[
              styles.sticker,
              {
                left: left + (across - weekSticker.width) / 2,
                top: weekSticker.first + sticker * weekSticker.apart,
                width: weekSticker.width,
                height: weekSticker.height,
              },
            ]}
          />
        ))}
      </Fragment>
    );
  });
}

function MonthDrawing({
  weekdays,
  days,
  before,
}: {
  weekdays: string[];
  days: CardDay[];
  before: string | null;
}) {
  const {
    dayInset,
    day: across,
    weeksTop,
    week,
    dayNumberInset,
    dot,
    dotBelow,
    today: box,
    todayRing,
  } = pile.drawing;
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );
  return (
    <>
      {weekdays.map((weekday, index) => (
        <Text
          key={`${weekday}${String(index)}`}
          style={[styles.weekday, { left: dayInset + index * across, width: across }]}
        >
          {weekday}
        </Text>
      ))}
      {weeks.map((daysOfWeek, row) => {
        const top = weeksTop + row * week;
        return (
          <View key={daysOfWeek[0]?.date ?? row}>
            <View style={[styles.rule, { left: dayInset, right: 0, top: top - dayNumberInset }]} />
            {daysOfWeek.map((day, column) => {
              const left = dayInset + column * across;
              return (
                <View key={day.date}>
                  <Text
                    style={[
                      styles.monthDay,
                      { left: left + dayNumberInset, top },
                      day.today
                        ? styles.onToday
                        : !day.inMonth
                          ? styles.faint
                          : day.past
                            ? textState.past
                            : null,
                    ]}
                  >
                    {Number(day.date.slice(8))}
                  </Text>
                  {day.today || day.date === before ? (
                    <View
                      style={[
                        styles.ringed,
                        { left, top: top - dayNumberInset, width: box + 1, height: box + 1 },
                      ]}
                    >
                      {day.today ? (
                        <TodayRing
                          width={todayRing.across}
                          stroke={todayRing.stroke}
                          drawing={before !== null}
                        />
                      ) : (
                        <FadingRing width={todayRing.across} stroke={todayRing.stroke} />
                      )}
                    </View>
                  ) : null}
                  {day.events ? (
                    <View
                      style={[
                        styles.dot,
                        { left: left + dayNumberInset + 1, top: top + dotBelow, width: dot },
                      ]}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    height: pile.card.height,
    backgroundColor: colours.page,
    borderTopLeftRadius: pile.corner,
    borderTopRightRadius: pile.corner,
    boxShadow: boxShadow(pile.shadow),
  },
  ring: {
    position: "absolute",
    top: -pile.rings.rise,
    width: pile.rings.width,
    height: pile.rings.height,
    borderRadius: radii.sticker,
    backgroundColor: colours.binding,
  },
  name: {
    position: "absolute",
    left: pile.inset,
    right: pile.inset,
    ...textStyle(pile.text.name),
  },
  line: {
    position: "absolute",
    left: pile.inset,
    right: pile.inset / 2,
    ...textStyle(pile.text.line),
  },
  drawing: {
    position: "absolute",
    left: 0,
    right: 0,
    top: pile.drawingTop,
    bottom: 0,
    overflow: "hidden",
    pointerEvents: "none",
  },
  rule: { position: "absolute", height: lines.hairline, backgroundColor: colours.guide },
  margin: {
    position: "absolute",
    top: -pile.drawingTop,
    bottom: 0,
    width: lines.hairline,
    backgroundColor: colours.margin,
  },
  sticker: {
    ...stuck,
    position: "absolute",
    borderRadius: radii.sticker,
    borderWidth: lines.hairline,
    borderColor: colours.dot,
    backgroundColor: colours.sticker,
  },
  column: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: lines.hairline,
    backgroundColor: colours.guide,
  },
  weekDay: { position: "absolute", top: 1, textAlign: "center", ...textStyle(pile.text.weekDay) },
  today: {
    position: "absolute",
    top: 0,
    height: pile.drawing.today,
    alignItems: "center",
    justifyContent: "center",
  },
  inBox: { position: "relative", top: 0 },
  onToday: { ...textState.alert, ...textState.chosen },
  faint: { color: colours.outline },
  weekday: { position: "absolute", top: 0, textAlign: "center", ...textStyle(pile.text.weekday) },
  monthDay: { position: "absolute", ...textStyle(pile.text.monthDay) },
  ringed: { position: "absolute", pointerEvents: "none" },
  dot: {
    position: "absolute",
    height: pile.drawing.dot,
    borderRadius: radii.round,
    backgroundColor: colours.faint,
  },
});
