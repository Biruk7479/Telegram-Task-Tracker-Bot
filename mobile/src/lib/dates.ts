// Calendar arithmetic on "YYYY-MM-DD" keys. The server decides what "today" is
// (a day runs 06:00 to 06:00 in Addis Ababa), so nothing here asks the phone's
// clock. Weeks start on Monday everywhere.
const DAY = 86_400_000;
const at = (key: string) => Date.parse(`${key}T12:00:00Z`);

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const addDays = (key: string, n: number) => new Date(at(key) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
/** 0 = Monday … 6 = Sunday. */
export const weekIndex = (key: string) => (new Date(at(key)).getUTCDay() + 6) % 7;
export const mondayOf = (key: string) => addDays(key, -weekIndex(key));

const parts = (key: string) => ({ year: +key.slice(0, 4), month: +key.slice(5, 7) - 1, day: +key.slice(8, 10) });
export const dayNumber = (key: string) => parts(key).day;
export const monthName = (key: string) => MONTHS[parts(key).month];
const weekdayName = (key: string) => WEEKDAYS[new Date(at(key)).getUTCDay()];

/** "Thursday 24 December" */
export const longDate = (key: string) => `${weekdayName(key)} ${dayNumber(key)} ${monthName(key)}`;
/** "Thu 24 Dec" */
export const shortDate = (key: string) => `${weekdayName(key).slice(0, 3)} ${dayNumber(key)} ${monthName(key).slice(0, 3)}`;

/** "2026-12" moved by n months. */
export const addMonths = (month: string, n: number) => {
  const total = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};
export const monthTitle = (month: string, short = false) => {
  const name = MONTHS[+month.slice(5, 7) - 1] ?? '';
  return `${short ? name.slice(0, 3) : name} ${month.slice(0, 4)}`;
};

/** Whole Monday-to-Sunday weeks that cover the month, always 7 days a row. */
export const monthWeeks = (month: string) => {
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks: string[][] = [];
  for (let d = mondayOf(first); d <= last; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return weeks;
};
