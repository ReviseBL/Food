/**
 * Small parser for the common subset of OSM `opening_hours`:
 * "24/7", "Mo-Fr 11:00-22:00; Sa,Su 12:00-23:00", "Mo off", ranges past midnight,
 * comma-joined rules ("Mo-Th 12:00-22:00, Fr-Sa 12:00-24:00"). PH/SH rules are skipped.
 * Anything fancier (months, weeks, sunrise, comments) returns null = unknown.
 */

const DAY_CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;
type Range = [number, number];
export type WeekSchedule = Range[][];

const DAY = "(?:Mo|Tu|We|Th|Fr|Sa|Su)";
const DAY_ITEM = `(?:${DAY}(?:\\s*-\\s*${DAY})?|PH|SH)`;
const DAY_SPEC = new RegExp(`^(${DAY_ITEM}(?:\\s*,\\s*${DAY_ITEM})*)(?:\\s+|$)`);
const UNSUPPORTED = /jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|week|sunrise|sunset|dawn|dusk|easter|"|\|\||\[|\+|unknown/i;

function minutes(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]);
  return total <= 24 * 60 ? total : null;
}

function expandDays(spec: string): number[] | "holiday" {
  const days = new Set<number>();
  let holidayOnly = true;
  for (const item of spec.split(",").map((part) => part.trim())) {
    if (item === "PH" || item === "SH") continue;
    holidayOnly = false;
    const [from, to] = item.split("-").map((part) => DAY_CODES.indexOf(part.trim() as (typeof DAY_CODES)[number]));
    if (to === undefined) { days.add(from); continue; }
    for (let day = from; ; day = (day + 1) % 7) { days.add(day); if (day === to) break; }
  }
  return holidayOnly ? "holiday" : [...days];
}

export function parseOpeningHours(raw: string | undefined | null): WeekSchedule | null {
  const value = raw?.trim();
  if (!value) return null;
  if (value === "24/7") return DAY_CODES.map(() => [[0, 1440]]);
  if (UNSUPPORTED.test(value)) return null;

  const week: WeekSchedule = DAY_CODES.map(() => []);
  // "Mo-Th 12:00-22:00, Fr-Sa 12:00-24:00" is two rules written with a comma.
  const rules = value.replace(/(\d)\s*,\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/g, "$1;").split(";").map((rule) => rule.trim()).filter(Boolean);
  if (!rules.length) return null;

  for (const rule of rules) {
    const daysMatch = rule.match(DAY_SPEC);
    let days: number[] = [0, 1, 2, 3, 4, 5, 6];
    let rest = rule;
    if (daysMatch) {
      const expanded = expandDays(daysMatch[1]);
      if (expanded === "holiday") continue;
      days = expanded;
      rest = rule.slice(daysMatch[0].length).trim();
    }
    rest = rest.replace(/^:\s*/, "");
    let ranges: Range[] = [];
    if (/^(off|closed)$/i.test(rest)) {
      ranges = [];
    } else {
      for (const part of rest.split(",")) {
        const [startText, endText] = part.split("-");
        const start = startText === undefined ? null : minutes(startText);
        const end = endText === undefined ? null : minutes(endText);
        if (start === null || end === null) return null;
        ranges.push([start, end <= start ? end + 1440 : end]);
      }
      if (!ranges.length) return null;
    }
    // In OSM a later rule replaces earlier ones for the days it names.
    for (const day of days) week[day] = ranges;
  }
  return week;
}

export type OpenState = { open: boolean; label: string } | null;

function hhmm(total: number) {
  const value = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

/** Whether a place is open at `now`, with a short Polish label ("otwarte do 22:00"). */
export function openState(raw: string | undefined | null, now = new Date()): OpenState {
  const week = parseOpeningHours(raw);
  if (!week) return null;
  const day = (now.getDay() + 6) % 7;
  const minute = now.getHours() * 60 + now.getMinutes();
  const yesterday = (day + 6) % 7;
  const current = week[day].find(([start, end]) => minute >= start && minute < end)
    ?? week[yesterday].map(([start, end]) => [start - 1440, end - 1440] as Range).find(([start, end]) => minute >= start && minute < end);
  if (current) {
    if (current[1] - current[0] >= 1440) return { open: true, label: "otwarte całą dobę" };
    return { open: true, label: `otwarte do ${hhmm(current[1])}` };
  }
  const later = week[day].filter(([start]) => start > minute).sort((a, b) => a[0] - b[0])[0];
  if (later) return { open: false, label: `otwarcie o ${hhmm(later[0])}` };
  return { open: false, label: "teraz zamknięte" };
}

const PL_DAYS = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

function rangeText([start, end]: Range) {
  if (end - start >= 1440) return "całą dobę";
  return `${hhmm(start)}–${end === 1440 ? "24:00" : hhmm(end)}`;
}

/** Today's opening hours as text ("11:00–22:00", "zamknięte"), or null when unknown. */
export function todayHours(raw: string | undefined | null, now = new Date()) {
  const week = parseOpeningHours(raw);
  if (!week) return null;
  const today = week[(now.getDay() + 6) % 7];
  return today.length ? today.map(rangeText).join(", ") : "zamknięte";
}

/** Whole week grouped into runs of days with equal hours: "pn–pt 11:00–22:00 · sob–nd 12:00–23:00". */
export function weekSummary(raw: string | undefined | null) {
  const week = parseOpeningHours(raw);
  if (!week) return null;
  const texts = week.map((ranges) => (ranges.length ? ranges.map(rangeText).join(", ") : "zamknięte"));
  if (texts.every((text) => text === texts[0])) return texts[0] === "całą dobę" ? "codziennie, całą dobę" : `codziennie ${texts[0]}`;
  const runs: string[] = [];
  for (let day = 0; day < 7;) {
    let end = day;
    while (end + 1 < 7 && texts[end + 1] === texts[day]) end += 1;
    const days = end === day ? PL_DAYS[day] : `${PL_DAYS[day]}–${PL_DAYS[end]}`;
    runs.push(`${days} ${texts[day]}`);
    day = end + 1;
  }
  return runs.join(" · ");
}
