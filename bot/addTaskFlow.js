// The /addtask conversation as a small state machine, kept apart from
// Telegram so it can be tested on its own. Each call takes what the person
// typed or tapped and says what to show next:
//
//   { state, messages, picked, update, created }
//
// - state: the conversation so far, or null once it is over
// - messages: new messages to send, each { text (HTML), buttons }
// - picked: the button press answered the question above it; show this
//   label under it and remove its buttons
// - update: redraw the question above in place (day toggles)
// - created: the task that was saved
//
// Buttons are rows of { text, data }; the caller sends data as `at|<data>`.
// Categories come from the assignees' list (shared for both); a new one is
// only added when the task is actually created, so cancelling leaves nothing.

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // buttons start on Monday
const KINDS = [
  ['daily', '📅 Every day'],
  ['weekly', '📆 Some days'],
  ['one-time', '📌 Once'],
  ['flexible', '🔄 Whenever'],
];
const MAX_NAME = 100;
const MAX_CATEGORY = 40;

const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// "7", "7:30", "07:30", "7.30", "730", "7pm", "7:30 pm", "19:00" → "HH:MM".
function parseClock(text) {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(clean(text).toLowerCase());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const half = m[3]?.[0];
  if (half) {
    if (hour < 1 || hour > 12) return null;
    if (half === 'p' && hour !== 12) hour += 12;
    if (half === 'a' && hour === 12) hour = 0;
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

// "Mon,Wed,Fri", "M W F", "mon wed", "1,3,5", "weekdays", "weekends", "every day".
function parseWeekdays(text) {
  const t = clean(text).toLowerCase();
  if (/^(weekdays?|work ?days)$/.test(t)) return [1, 2, 3, 4, 5];
  if (/^weekends?$/.test(t)) return [0, 6];
  if (/^(every ?day|daily|all)$/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  const map = {
    su: 0, sun: 0, sunday: 0, m: 1, mo: 1, mon: 1, monday: 1, t: 2, tu: 2, tue: 2, tues: 2, tuesday: 2,
    w: 3, we: 3, wed: 3, wednesday: 3, th: 4, thu: 4, thur: 4, thurs: 4, thursday: 4,
    f: 5, fr: 5, fri: 5, friday: 5, s: 6, sa: 6, sat: 6, saturday: 6,
  };
  const parts = t.split(/[\s,;/&]+|\band\b/).filter(Boolean);
  if (!parts.length) return null;
  const out = new Set();
  for (const p of parts) {
    if (/^[0-6]$/.test(p)) out.add(Number(p));
    else if (map[p] !== undefined) out.add(map[p]);
    else return null;
  }
  return [...out].sort((a, b) => a - b);
}

const addDays = (dateKey, n) => {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// "today", "tomorrow", "2026-12-25", "25/12/2026", "25-12" (this year) → "YYYY-MM-DD".
function parseDay(text, today) {
  const t = clean(text).toLowerCase();
  if (t === 'today') return today;
  if (t === 'tomorrow') return addDays(today, 1);
  let y; let m; let d;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (match) [, y, m, d] = match.map(Number);
  else if ((match = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(t))) {
    d = Number(match[1]);
    m = Number(match[2]);
    y = match[3] ? Number(match[3]) : Number(today.slice(0, 4));
  } else return null;
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const check = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === key ? key : null;
}

const daysText = (days) => (days.length === 7 ? 'every day' : DAY_ORDER.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(', '));

// ---------- questions ----------

const ask = {
  name: () => ({ text: '📝 <b>New task.</b> What should we call it?\n\n<i>e.g. Morning prayer, Gym, Read 20 pages. Send /stop any time to cancel.</i>' }),
  description: () => ({
    text: '📄 Any notes for it? Type them, or tap Skip.',
    buttons: [[{ text: '⏭ Skip', data: 'skip' }]],
  }),
  who: (ctx) => ({
    text: '👥 Who does this task?',
    buttons: [
      [{ text: '👤 Just me', data: 'who|me' }, { text: `👤 Just ${ctx.partnerName}`, data: 'who|partner' }],
      [{ text: '👫 Both of us', data: 'who|both' }],
    ],
  }),
  mode: () => ({
    text: '🤝 How do you both do it?\n\n• <b>Each of us</b>: you both have to do it; a miss costs only the one who missed.\n• <b>Together</b>: one result for both; done by either counts for both.',
    buttons: [[{ text: '👥 Each of us', data: 'mode|each' }, { text: '🤝 Together', data: 'mode|pooled' }]],
  }),
  category: (state) => {
    const rows = [];
    for (let i = 0; i < state.areas.length; i += 2) {
      rows.push(state.areas.slice(i, i + 2).map((name, j) => ({ text: name, data: `cat|${i + j}` })));
    }
    rows.push([{ text: '➕ New category', data: 'cat|new' }, { text: '⏭ No category', data: 'cat|none' }]);
    const whose = state.data.assignedTo.length > 1 ? 'shared' : state.owner === 'zen' ? `${state.names.zen}'s` : `${state.names.li}'s`;
    return {
      text: state.areas.length
        ? `🗂 Which category? These are the ${whose} ones.\n\n<i>Or type a new name to add it.</i>`
        : `🗂 There are no ${whose} categories yet. Add one, or skip.\n\n<i>You can also just type a name.</i>`,
      buttons: rows,
    };
  },
  categoryNew: () => ({ text: `✏️ Type the name of the new category (up to ${MAX_CATEGORY} letters).` }),
  kind: () => ({
    text: '📅 How often?',
    buttons: [KINDS.slice(0, 2).map(([k, label]) => ({ text: label, data: `kind|${k}` })),
      KINDS.slice(2).map(([k, label]) => ({ text: label, data: `kind|${k}` }))],
  }),
  days: (days) => ({
    text: `📆 Which days? Tap to choose, then Done.\n\n<i>You can also type them: Mon, Wed, Fri · weekdays · weekends</i>\n\nChosen: <b>${days.length ? daysText(days) : 'none yet'}</b>`,
    buttons: [
      DAY_ORDER.slice(0, 4).map((d) => ({ text: `${days.includes(d) ? '✅' : '▫️'} ${DAY_NAMES[d]}`, data: `day|${d}` })),
      DAY_ORDER.slice(4).map((d) => ({ text: `${days.includes(d) ? '✅' : '▫️'} ${DAY_NAMES[d]}`, data: `day|${d}` })),
      [{ text: '✔️ Done', data: 'day|done' }],
    ],
  }),
  date: () => ({
    text: '📌 Which day? Tap one, or type a date like <code>2026-12-25</code> or <code>25/12</code>.',
    buttons: [[{ text: 'Today', data: 'date|today' }, { text: 'Tomorrow', data: 'date|tomorrow' }]],
  }),
  time: () => ({ text: '⏰ What time should I remind you? e.g. <code>7:30</code>, <code>21:00</code> or <code>7pm</code>' }),
  confirm: (state) => ({
    text: `<b>Create this task?</b>\n\n${summary(state)}`,
    buttons: [[{ text: '✅ Create', data: 'ok|yes' }, { text: '✖️ Cancel', data: 'ok|no' }]],
  }),
};

function whoText(state) {
  const { assignedTo, mode } = state.data;
  if (assignedTo.length > 1) return `Both of you${mode === 'pooled' ? ' (together, one result)' : ' (each of you)'}`;
  return assignedTo[0] === state.userId ? 'You' : state.partnerName;
}

function whenText(data) {
  const time = data.schedule.time ? ` at ${data.schedule.time}` : '';
  switch (data.type) {
    case 'daily': return `Every day${time}`;
    case 'weekly': return `${daysText(data.schedule.days)}${time}`;
    case 'one-time': return `${data.schedule.date}${time}`;
    default: return 'Whenever (no set time)';
  }
}

function summary(state) {
  const { data } = state;
  const lines = [`<b>${esc(data.name)}</b>`];
  if (data.description) lines.push(`<i>${esc(data.description)}</i>`);
  lines.push(`👥 ${esc(whoText(state))}`);
  lines.push(`🗂 ${data.area ? `${esc(data.area)}${data.newArea ? ' <i>(new category)</i>' : ''}` : 'No category'}`);
  lines.push(`📅 ${esc(whenText(data))}`);
  return lines.join('\n');
}

// ---------- steps ----------

const reply = (state, ...messages) => ({ state, messages });
const again = (state, problem, question) => reply(state, { text: `⚠️ ${problem}` }, question);

function start(ctx) {
  const state = {
    step: 'name',
    userId: String(ctx.userId),
    partnerId: String(ctx.partnerId),
    partnerName: ctx.partnerName,
    names: { zen: ctx.names?.zen ?? 'Zen', li: ctx.names?.li ?? 'Lily' },
    data: { schedule: {} },
  };
  return reply(state, ask.name());
}

async function toCategory(state, ctx) {
  state.owner = ctx.ownerFor(state.data.assignedTo);
  state.areas = (await ctx.listAreas(state.owner)).map((a) => a.area);
  state.step = 'category';
  return ask.category(state);
}

function setCategory(state, name) {
  const typed = clean(name);
  const same = state.areas.find((a) => a.toLowerCase() === typed.toLowerCase());
  state.data.area = same ?? typed;
  state.data.newArea = !same;
}

function afterKind(state) {
  const { type } = state.data;
  if (type === 'weekly') {
    state.step = 'days';
    state.data.schedule.days = [];
    return ask.days([]);
  }
  if (type === 'one-time') {
    state.step = 'date';
    return ask.date();
  }
  if (type === 'flexible') {
    state.step = 'confirm';
    return ask.confirm(state);
  }
  state.step = 'time';
  return ask.time();
}

function afterDaysOrDate(state) {
  state.step = 'time';
  return ask.time();
}

// input: { text } for a typed message, { button } for a tap (without "at|").
async function next(state, input, ctx) {
  const text = input.text !== undefined ? clean(input.text) : null;
  const [key, value] = String(input.button ?? '').split('|');

  switch (state.step) {
    case 'name': {
      if (!text) return reply(state, ask.name());
      if (text.length > MAX_NAME) return again(state, `Keep the name under ${MAX_NAME} characters.`, ask.name());
      state.data.name = text;
      state.step = 'description';
      return reply(state, ask.description());
    }

    case 'description': {
      if (key === 'skip') {
        state.data.description = '';
        state.step = 'who';
        return { ...reply(state, ask.who(state)), picked: 'No notes' };
      }
      if (!text) return reply(state, ask.description());
      state.data.description = /^(skip|no|none|-)$/i.test(text) ? '' : text;
      state.step = 'who';
      return reply(state, ask.who(state));
    }

    case 'who': {
      const choice = key === 'who' ? value : ({ me: 'me', 1: 'me', partner: 'partner', 2: 'partner', both: 'both', 3: 'both' })[String(text).toLowerCase()];
      if (!choice) return reply(state, ask.who(state));
      state.data.assignedTo = choice === 'me' ? [state.userId]
        : choice === 'partner' ? [state.partnerId]
          : [state.userId, state.partnerId];
      const picked = key ? ({ me: 'Just me', partner: `Just ${state.partnerName}`, both: 'Both of us' })[choice] : undefined;
      if (choice === 'both') {
        state.step = 'mode';
        return { ...reply(state, ask.mode()), picked };
      }
      state.data.mode = 'each';
      return { ...reply(state, await toCategory(state, ctx)), picked };
    }

    case 'mode': {
      if (key !== 'mode' || !['each', 'pooled'].includes(value)) return reply(state, ask.mode());
      state.data.mode = value;
      return { ...reply(state, await toCategory(state, ctx)), picked: value === 'pooled' ? 'Together' : 'Each of us' };
    }

    case 'category': {
      if (key === 'cat' && value === 'new') {
        state.step = 'category_new';
        return { ...reply(state, ask.categoryNew()), picked: 'New category' };
      }
      if (key === 'cat' && value === 'none') {
        state.data.area = '';
        state.data.newArea = false;
        state.step = 'kind';
        return { ...reply(state, ask.kind()), picked: 'No category' };
      }
      if (key === 'cat' && state.areas[Number(value)] !== undefined) {
        setCategory(state, state.areas[Number(value)]);
        state.step = 'kind';
        return { ...reply(state, ask.kind()), picked: state.data.area };
      }
      if (text) {
        if (text.length > MAX_CATEGORY) return again(state, `Keep the category under ${MAX_CATEGORY} characters.`, ask.category(state));
        setCategory(state, text);
        state.step = 'kind';
        return reply(state, ask.kind());
      }
      return reply(state, ask.category(state));
    }

    case 'category_new': {
      if (!text) return reply(state, ask.categoryNew());
      if (text.length > MAX_CATEGORY) return again(state, `Keep the category under ${MAX_CATEGORY} characters.`, ask.categoryNew());
      setCategory(state, text);
      state.step = 'kind';
      return reply(state, ask.kind());
    }

    case 'kind': {
      const kind = key === 'kind' ? value : null;
      if (!KINDS.some(([k]) => k === kind)) return reply(state, ask.kind());
      state.data.type = kind;
      state.data.schedule = {};
      return { ...reply(state, afterKind(state)), picked: KINDS.find(([k]) => k === kind)[1] };
    }

    case 'days': {
      const days = state.data.schedule.days;
      if (key === 'day' && value === 'done') {
        if (!days.length) return { state, messages: [], update: ask.days(days), notice: 'Pick at least one day first' };
        return { ...reply(state, afterDaysOrDate(state)), picked: daysText(days) };
      }
      if (key === 'day' && /^[0-6]$/.test(value)) {
        const d = Number(value);
        state.data.schedule.days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b);
        return { state, messages: [], update: ask.days(state.data.schedule.days) };
      }
      if (text) {
        const parsed = parseWeekdays(text);
        if (!parsed?.length) return again(state, 'I could not read those days. Try "Mon, Wed, Fri" or "weekdays".', ask.days(days));
        if (parsed.length === 7) {
          state.data.type = 'daily';
          delete state.data.schedule.days;
        } else {
          state.data.schedule.days = parsed;
        }
        return reply(state, afterDaysOrDate(state));
      }
      return reply(state, ask.days(days));
    }

    case 'date': {
      const raw = key === 'date' ? value : text;
      if (!raw) return reply(state, ask.date());
      const day = parseDay(raw, ctx.today());
      if (!day) return again(state, 'That is not a date I can use. Try 2026-12-25 or 25/12.', ask.date());
      if (day < ctx.today()) return again(state, 'That day has already passed. Pick today or later.', ask.date());
      state.data.schedule.date = day;
      return { ...reply(state, afterDaysOrDate(state)), picked: key ? day : undefined };
    }

    case 'time': {
      const time = text ? parseClock(text) : null;
      if (!time) return again(state, 'Use a time like 7:30, 21:00 or 7pm.', ask.time());
      state.data.schedule.time = time;
      state.step = 'confirm';
      return reply(state, ask.confirm(state));
    }

    case 'confirm': {
      if (key === 'ok' && value === 'no') return { state: null, messages: [{ text: '👍 Cancelled. Nothing was added.' }], picked: 'Cancelled' };
      if (key !== 'ok' || value !== 'yes') return reply(state, ask.confirm(state));
      const { data } = state;
      if (data.area && data.newArea) await ctx.addArea(state.owner, data.area);
      const created = await ctx.createTask({
        name: data.name,
        description: data.description ?? '',
        type: data.type,
        schedule: data.schedule,
        assignedTo: data.assignedTo,
        mode: data.assignedTo.length > 1 ? data.mode ?? 'each' : 'each',
        area: data.area ?? '',
      });
      return {
        state: null,
        created,
        picked: 'Created',
        messages: [{ text: `✅ <b>Task created</b>\n\n${summary(state)}\n\n<i>It shows up in the app, the widgets and the website right away.</i>` }],
      };
    }

    default:
      return { state: null, messages: [{ text: 'That conversation ended. Send /addtask to start again.' }] };
  }
}

module.exports = { start, next, parseClock, parseWeekdays, parseDay, summary };
