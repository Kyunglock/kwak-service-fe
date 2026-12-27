// Dates are US exchange-local YYYY-MM-DD, not the Korean timestamp of the close.
// NYSE cash equities calendar: https://www.nyse.com/trade/hours-calendars
// Early closes are trading sessions. Update extraordinary closures when announced.
const specialClosures = new Set(['2025-01-09']);
const calendars = new Map<number, Set<string>>();

function holidays(year: number) {
  const cached = calendars.get(year);
  if (cached) return cached;
  const closed = new Set<string>();
  const day = (month: number, date: number) => new Date(Date.UTC(year, month - 1, date));
  const add = (month: number, date: number) => closed.add(day(month, date).toISOString().slice(0, 10));
  function observed(month: number, date: number) {
    const weekday = day(month, date).getUTCDay();
    // A Saturday New Year's Day does not close the preceding year-end session.
    add(month, date + (weekday === 0 ? 1 : weekday === 6 && month !== 1 ? -1 : 0));
  }
  function weekdayOnOrAfter(month: number, date: number, weekday: number) {
    add(month, date + (weekday - day(month, date).getUTCDay() + 7) % 7);
  }
  observed(1, 1);
  weekdayOnOrAfter(1, 15, 1);
  weekdayOnOrAfter(2, 15, 1);
  weekdayOnOrAfter(5, 25, 1);
  if (year >= 2022) observed(6, 19);
  observed(7, 4);
  weekdayOnOrAfter(9, 1, 1);
  weekdayOnOrAfter(11, 22, 4);
  observed(12, 25);

  // Gregorian Easter (Meeus/Jones/Butcher), less two days for Good Friday.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const f = Math.floor((b + 8) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - f + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = h + l - 7 * m + 114;
  add(Math.floor(easter / 31), easter % 31 - 1);
  calendars.set(year, closed);
  return closed;
}

export function isUsSession(date: string) {
  const weekday = new Date(date).getUTCDay();
  return weekday > 0 && weekday < 6 && !specialClosures.has(date) &&
    !holidays(Number(date.slice(0, 4))).has(date);
}
