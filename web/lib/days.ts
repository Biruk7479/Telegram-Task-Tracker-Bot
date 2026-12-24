// Calendar arithmetic on "YYYY-MM-DD" keys. The server decides what "today"
// is (a day runs 06:00 to 06:00 in Addis Ababa), never the browser's clock.
// Weeks start on Monday, like in the app.
const DAY = 86_400_000;
const at = (key: string) => Date.parse(`${key}T12:00:00Z`);

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const addDays = (key: string, n: number) => new Date(at(key) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
/** 0 = Monday … 6 = Sunday. */
export const weekIndex = (key: string) => (new Date(at(key)).getUTCDay() + 6) % 7;
export const dayNumber = (key: string) => Number(key.slice(8, 10));

/** "Thursday 24 December" */
export const longDate = (key: string) => `${WEEKDAYS[weekIndex(key)]} ${dayNumber(key)} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
/** "Thu 24 Dec" */
export const shortDate = (key: string) => {
  const [weekday, day, month] = longDate(key).split(' ');
  return `${weekday.slice(0, 3)} ${day} ${month.slice(0, 3)}`;
};

/** "2026-12" moved by n months. */
export const addMonths = (month: string, n: number) => {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};
export const monthTitle = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Whole Monday-to-Sunday weeks that cover the month, always 7 days a row. */
export const monthWeeks = (month: string) => {
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks: string[][] = [];
  for (let d = addDays(first, -weekIndex(first)); d <= last; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return weeks;
};
