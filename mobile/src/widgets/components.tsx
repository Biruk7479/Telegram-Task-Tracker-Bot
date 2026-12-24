// Home-screen widgets, built from react-native-android-widget primitives.
// The look follows the Reminder app: a soft rounded card, round checkboxes you
// tap to tick (tap again to untick), a quiet time line under each task, and a
// + button to add one. Colors, transparency, text size and whether finished
// tasks stay listed come from the Widgets screen (see prefs.ts / look.ts).
// Every widget takes the same data and its own size in dp, and fits itself to
// that size, so any combination can share one home screen.
import { FlexWidget, ListWidget, OverlapWidget, SvgWidget, TextWidget, type FlexWidgetStyle } from 'react-native-android-widget';
import type { Board, DaySummary, Member, Occurrence, RangeReport } from '../lib/types';
import { counterText, myOpenList, shortNumber } from '../lib/local';
import type { Color, Look } from './look';
import type { WidgetPrefs } from './prefs';
import { checkSvg, clockSvg, flameSvg, plusSvg, refreshSvg, ringSvg, splitCellSvg, type CheckState } from './svg';

export interface WidgetData {
  board: Board | null;
  meId: string | null;
  month?: RangeReport | null;
  offline?: boolean;
  loggedOut?: boolean;
  /** Ticks saved on the phone that the server has not confirmed yet. */
  syncing?: number;
  /** For the preview of the one-task widget, which is drawn natively on the home screen. */
  streak?: number;
}

export interface Size {
  width: number;
  height: number;
}

type P = { data: WidgetData; size: Size; look: Look; prefs: WidgetPrefs };

const PAD = 14;
const RADIUS = 26;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const ADD_TASK_URI = 'lizen://task/new';

// ---------- helpers ----------

const membersOf = (data: WidgetData) => {
  const members = data.board?.members ?? [];
  const meIndex = Math.max(0, members.findIndex((m) => m.userId === data.meId));
  return {
    members,
    meIndex,
    me: members[meIndex] as Member | undefined,
    partner: members[1 - meIndex] as Member | undefined,
  };
};

const colorOf = (data: WidgetData, userId: string | undefined, look: Look) =>
  (userId && userId === data.meId ? look.accent : look.partner);

// A day runs 06:00 → 06:00 (the server's closeHour), so a 21:00 task is
// overdue at 00:30 and a 07:00 task is not yet due at 05:00. Clock times are
// compared as minutes since 06:00.
const DAY_START_MIN = 6 * 60;
const sinceDayStart = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h * 60 + (m || 0) - DAY_START_MIN + 1440) % 1440;
};
const nowSinceDayStart = () => {
  const d = new Date();
  return (d.getHours() * 60 + d.getMinutes() - DAY_START_MIN + 1440) % 1440;
};

// What the clock adds to a widget: which open tasks are overdue (drawn
// differently) changes as their times pass. Part of the redraw signature.
export const clockKey = (data: WidgetData) => {
  const now = nowSinceDayStart();
  const today = data.board?.today ?? '';
  const passed = (data.board?.members ?? []).flatMap((m) => [...m.items, ...m.yesterdayPending])
    .filter((o) => o.status === 'pending' && (o.date < today || (!!o.time && sinceDayStart(o.time) < now)))
    .length;
  return `${today}|${passed}`;
};

const dateLabel = (dateKey: string) => {
  const d = new Date(`${dateKey}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

const checkState = (o: Occurrence): CheckState => {
  if (o.status === 'done') return 'done';
  if (o.status === 'missed' || o.status === 'ignored') return 'missed';
  if (o.status === 'excused') return 'excused';
  if (o.target > 1 && o.progress > 0) return 'partial';
  return 'todo';
};

const isOverdue = (o: Occurrence, today: string) =>
  o.status === 'pending' && (o.date < today || (!!o.time && o.date === today && sinceDayStart(o.time) < nowSinceDayStart()));

// Open items first (yesterday's, then by time), then the finished ones.
const sortForList = (list: Occurrence[]) => [...list].sort((a, b) => {
  const open = Number(a.status !== 'pending') - Number(b.status !== 'pending');
  if (open) return open;
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.time ?? '99:99').localeCompare(b.time ?? '99:99');
});

const visible = (list: Occurrence[], prefs: WidgetPrefs) =>
  (prefs.showCompleted ? list : list.filter((o) => o.status === 'pending' || o.status === 'missed' || o.status === 'ignored'));

const nextUp = (data: WidgetData) => {
  if (!data.board || !data.meId) return { next: undefined, left: 0 };
  const open = sortForList(myOpenList(data.board, data.meId)).filter((o) => o.status === 'pending');
  return { next: open[0], left: open.length };
};

// ---------- building blocks ----------

function Label({ text, look, size = 15, color, weight = '400', lines = 1, flex, align }: {
  text: string; look: Look; size?: number; color?: Color; weight?: '400' | '500' | '600' | '700' | '800';
  lines?: number; flex?: number; align?: 'left' | 'center' | 'right';
}) {
  return (
    <TextWidget
      text={text}
      maxLines={lines}
      truncate="END"
      allowFontScaling={false}
      style={{
        fontSize: Math.round(size * look.scale * 10) / 10,
        color: color ?? look.text,
        fontWeight: weight,
        ...(flex ? { flex } : {}),
        ...(align ? { textAlign: align } : {}),
        ...(look.shadow ? { textShadowColor: 'rgba(0, 0, 0, 0.45)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } } : {}),
      }}
    />
  );
}

// The card. The gradient and the border sit on two nested views because the
// library draws a backgroundGradient as its own drawable, replacing any
// border set on the same view.
function Card({ look, children, clickAction = 'OPEN_APP', style }: { look: Look; children: any; clickAction?: string; style?: FlexWidgetStyle }) {
  return (
    <FlexWidget
      clickAction={clickAction}
      style={{
        height: 'match_parent', width: 'match_parent', borderRadius: RADIUS,
        backgroundGradient: { from: look.bgFrom, to: look.bgTo, orientation: 'TL_BR' },
      }}
    >
      <FlexWidget
        style={{
          height: 'match_parent', width: 'match_parent', borderRadius: RADIUS,
          borderWidth: 1, borderColor: look.border, padding: PAD - 1, flexDirection: 'column', ...style,
        }}
      >
        {children}
      </FlexWidget>
    </FlexWidget>
  );
}

function Notice({ look, title, body, clickAction = 'OPEN_APP' }: { look: Look; title: string; body?: string; clickAction?: string }) {
  return (
    <Card look={look} clickAction={clickAction} style={{ justifyContent: 'center', alignItems: 'center' }}>
      <Label look={look} text={title} weight="700" size={16} align="center" />
      {body ? <Label look={look} text={body} color={look.sub} size={13} lines={2} align="center" /> : null}
    </Card>
  );
}

function Bar({ fraction, color, track, width, height = 6 }: { fraction: number; color: Color; track: Color; width: number; height?: number }) {
  const w = Math.max(4, Math.round(width));
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * w);
  return (
    <FlexWidget style={{ width: w, height, backgroundColor: track, borderRadius: height / 2, flexDirection: 'row' }}>
      {filled > 0 ? <FlexWidget style={{ width: Math.max(height, filled), height, backgroundColor: color, borderRadius: height / 2 }} /> : null}
    </FlexWidget>
  );
}

function Chip({ look, text, color, bg }: { look: Look; text: string; color?: Color; bg?: Color }) {
  return (
    <FlexWidget style={{ backgroundColor: bg ?? look.accentSoft, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Label look={look} text={text} size={12.5} weight="700" color={color ?? look.accent} />
    </FlexWidget>
  );
}

function IconButton({ svg, size, clickAction, clickActionData, marginLeft = 6 }: {
  svg: string; size: number; clickAction: string; clickActionData?: Record<string, unknown>; marginLeft?: number;
}) {
  // A slightly larger invisible box around the icon makes it easy to hit.
  const box = size + 10;
  return (
    <FlexWidget
      clickAction={clickAction}
      clickActionData={clickActionData}
      style={{ width: box, height: box, marginLeft, justifyContent: 'center', alignItems: 'center' }}
    >
      <SvgWidget svg={svg} style={{ width: size, height: size }} />
    </FlexWidget>
  );
}

function Header({ look, title, subtitle, right, add, refresh = true }: {
  look: Look; title: string; subtitle?: string; right?: any; add?: boolean; refresh?: boolean;
}) {
  const icon = Math.round(26 * look.scale);
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
      <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
        <Label look={look} text={title} weight="800" size={18} />
        {subtitle ? <Label look={look} text={subtitle} size={12.5} color={look.sub} /> : null}
      </FlexWidget>
      {right}
      {refresh ? <IconButton svg={refreshSvg(look.sub, Math.round(18 * look.scale))} size={Math.round(18 * look.scale)} clickAction="REFRESH" /> : null}
      {add ? <IconButton svg={plusSvg(look.onAccent, look.accent, icon)} size={icon} clickAction="OPEN_URI" clickActionData={{ uri: ADD_TASK_URI }} marginLeft={2} /> : null}
    </FlexWidget>
  );
}

const rowHeight = (look: Look) => Math.round(48 * look.scale);

// One task: round checkbox, name, and a small time line. Your own rows tick
// on tap (counters go +1; a finished one unticks); your partner's open the app.
function TaskRow({ o, look, mine, today, color, divider }: {
  o: Occurrence; look: Look; mine: boolean; today: string; color: Color; divider: boolean;
}) {
  const h = rowHeight(look);
  const box = Math.round(22 * look.scale);
  const state = checkState(o);
  const resolved = o.status !== 'pending';
  const overdue = isOverdue(o, today);
  const counter = counterText(o);
  const when = o.date < today ? 'Yesterday' : o.time ?? '';
  const meta = [when, counter && `${counter}${o.unit ? ` ${o.unit}` : ''}`].filter(Boolean).join(' · ');
  const metaColor = overdue ? look.danger : look.sub;
  const tick = mine && o.status !== 'void';
  const click = tick ? 'TOGGLE' : 'OPEN_APP';
  const clickData = { taskId: o.taskId, date: o.date };
  const checkColor = state === 'missed' ? look.danger : state === 'todo' ? (look.dark ? '#8C8A86' : '#A5A39F') : color;
  return (
    <FlexWidget
      clickAction={click}
      clickActionData={clickData}
      style={{
        width: 'match_parent', height: h, flexDirection: 'row', alignItems: 'center',
        ...(divider ? { borderBottomWidth: 1, borderBottomColor: look.faint } : {}),
      }}
    >
      <FlexWidget clickAction={click} clickActionData={clickData} style={{ width: box + 14, height: h, justifyContent: 'center' }}>
        <SvgWidget
          svg={checkSvg(state, String(checkColor), String(look.track), look.onAccent, box, o.target > 1 ? o.progress / o.target : 0)}
          style={{ width: box, height: box }}
        />
      </FlexWidget>
      <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center' }}>
        <Label look={look} text={o.taskName} size={15} weight={resolved ? '400' : '500'} color={resolved ? look.sub : look.text} />
        {meta ? (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
            {o.time && o.date === today ? <SvgWidget svg={clockSvg(String(metaColor), 11)} style={{ width: 11, height: 11, marginRight: 4 }} /> : null}
            <Label look={look} text={overdue && o.date === today ? `${meta} · overdue` : meta} size={12} color={metaColor} />
          </FlexWidget>
        ) : null}
      </FlexWidget>
    </FlexWidget>
  );
}

// A scrolling checklist (the Reminder-style list).
function TaskList({ list, look, mine, today, color, height, emptyTitle, emptyBody }: {
  list: Occurrence[]; look: Look; mine: boolean; today: string; color: Color; height: number; emptyTitle: string; emptyBody?: string;
}) {
  if (list.length === 0) {
    return (
      <FlexWidget style={{ width: 'match_parent', height, justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
        <Label look={look} text={emptyTitle} weight="700" size={15} align="center" />
        {emptyBody ? <Label look={look} text={emptyBody} size={12.5} color={look.sub} align="center" lines={2} /> : null}
      </FlexWidget>
    );
  }
  return (
    <ListWidget style={{ width: 'match_parent', height }}>
      {list.map((o, i) => (
        <TaskRow key={o._id} o={o} look={look} mine={mine} today={today} color={color} divider={i < list.length - 1} />
      ))}
    </ListWidget>
  );
}

// A fixed (non-scrolling) list for small spaces inside bigger widgets.
function ShortList({ list, look, mine, today, color, rows }: {
  list: Occurrence[]; look: Look; mine: boolean; today: string; color: Color; rows: number;
}) {
  if (list.length === 0) return <Label look={look} text="Nothing scheduled" size={13} color={look.sub} />;
  const shown = list.slice(0, list.length > rows ? Math.max(1, rows - 1) : rows);
  const hidden = list.length - shown.length;
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'column' }}>
      {shown.map((o, i) => (
        <TaskRow key={o._id} o={o} look={look} mine={mine} today={today} color={color} divider={i < shown.length - 1 || hidden > 0} />
      ))}
      {hidden > 0 ? <Label look={look} text={`+${hidden} more — tap to open`} size={12} color={look.sub} /> : null}
    </FlexWidget>
  );
}

// A ring with text in the middle.
function Ring({ look, fraction, color, size, stroke, center, centerSize = 18, sub }: {
  look: Look; fraction: number; color: Color; size: number; stroke: number; center: string; centerSize?: number; sub?: string;
}) {
  return (
    <OverlapWidget style={{ width: size, height: size }}>
      <SvgWidget svg={ringSvg(fraction, String(color), String(look.track), size, stroke)} style={{ width: size, height: size }} />
      <FlexWidget style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
        <Label look={look} text={center} weight="800" size={centerSize} align="center" />
        {sub ? <Label look={look} text={sub} size={10.5} color={look.sub} align="center" /> : null}
      </FlexWidget>
    </OverlapWidget>
  );
}

const stateColor = (d: DaySummary | undefined, userId: string | undefined, look: Look) =>
  (d && userId && d.members[userId] ? look.state[d.members[userId].state] : look.state.none);

function WeekCells({ data, look, cell }: { data: WidgetData; look: Look; cell: number }) {
  const { members } = membersOf(data);
  const [a, b] = members;
  const days = data.board?.weekDays ?? [];
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
      {days.map((d, i) => (
        <FlexWidget key={d.date} style={{ flexDirection: 'column', alignItems: 'center', marginRight: 4 }}>
          <SvgWidget
            svg={splitCellSvg(stateColor(d, a?.userId, look), stateColor(d, b?.userId, look), cell, d.date === data.board?.today ? look.text : undefined)}
            style={{ width: cell, height: cell }}
          />
          {cell >= 18 ? <Label look={look} text={DAY_LETTERS[i]} size={11} color={look.sub} /> : null}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

function GoalLine({ data, look, width }: { data: WidgetData; look: Look; width: number }) {
  const goal = data.board?.goals[0];
  if (!goal) return null;
  return (
    <FlexWidget style={{ flexDirection: 'column', width }}>
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
        <Label look={look} text={`💰 ${goal.name || 'Savings'}`} size={12.5} color={look.sub} flex={1} />
        <Label look={look} text={`${shortNumber(goal.current)} / ${shortNumber(goal.target)}`} size={12.5} weight="700" />
      </FlexWidget>
      <FlexWidget style={{ marginTop: 4 }}>
        <Bar fraction={goal.percent / 100} color={look.good} track={look.track} width={width} height={6} />
      </FlexWidget>
    </FlexWidget>
  );
}

const statusLine = (data: WidgetData) => {
  if (data.syncing) return `Saving ${data.syncing} tick${data.syncing === 1 ? '' : 's'}…`;
  if (data.offline) return 'Offline · showing saved';
  return '';
};

// ---------- the widgets ----------

// My today: the Reminder-style checklist. Scrolls when it is longer than the widget.
export function TodayWidget({ data, size, look, prefs }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board || !data.meId) return <Notice look={look} title="Loading…" />;
  const { me } = membersOf(data);
  const today = data.board.today;
  const all = sortForList(myOpenList(data.board, data.meId));
  const list = visible(all, prefs);
  const done = me?.done ?? 0;
  const total = me?.total ?? 0;
  const status = statusLine(data);
  const compact = size.height < 150;
  const headerH = Math.round((compact ? 30 : 44) * look.scale) + 12;
  const listH = Math.max(rowHeight(look), size.height - PAD * 2 - headerH);
  const allDone = total > 0 && done === total;
  return (
    <Card look={look}>
      <Header
        look={look}
        title="Today"
        subtitle={compact ? undefined : status || dateLabel(today)}
        add
        right={<Chip look={look} text={`${done}/${total}`} />}
      />
      <FlexWidget style={{ marginTop: 6, marginBottom: 4 }}>
        <Bar fraction={total ? done / total : 0} color={look.accent} track={look.track} width={size.width - PAD * 2} height={4} />
      </FlexWidget>
      <TaskList
        list={list}
        look={look}
        mine
        today={today}
        color={look.accent}
        height={listH}
        emptyTitle={allDone ? 'All done 🎉' : 'Nothing today'}
        emptyBody={allDone ? 'Nice work — see you tomorrow' : 'Tap + to add a task'}
      />
    </Card>
  );
}

// Next up: the one task to do now, with a big Done button.
export function NextWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board || !data.meId) return <Notice look={look} title="Loading…" />;
  const { me } = membersOf(data);
  const { next, left } = nextUp(data);
  const today = data.board.today;
  const done = me?.done ?? 0;
  const total = me?.total ?? 0;

  if (!next) {
    const ring = Math.max(48, Math.min(size.height - PAD * 2 - 40, size.width - PAD * 2, 96));
    return (
      <Card look={look} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Ring look={look} fraction={total ? done / total : 1} color={look.accent} size={ring} stroke={Math.max(6, ring / 10)} center={total ? '🎉' : '☕'} centerSize={ring / 3.2} />
        <Label look={look} text={total ? 'All done today' : 'Nothing scheduled'} weight="700" size={14} align="center" />
      </Card>
    );
  }

  const counter = next.target > 1;
  const overdue = isOverdue(next, today);
  const when = next.date < today ? 'From yesterday' : next.time ? `${next.time}${overdue ? ' · overdue' : ''}` : 'Any time today';
  const wide = size.width >= 260 && size.height < 150;
  const btnH = Math.round(38 * look.scale);
  const button = (
    <FlexWidget
      clickAction="TOGGLE"
      clickActionData={{ taskId: next.taskId, date: next.date }}
      style={{
        height: btnH, borderRadius: btnH / 2, backgroundColor: look.accent, flexDirection: 'row',
        justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, ...(wide ? {} : { width: 'match_parent' }),
      }}
    >
      <Label look={{ ...look, shadow: false }} text={counter ? `+1  ·  ${next.progress}/${next.target}` : '✓  Done'} weight="800" size={15} color={look.onAccent} />
    </FlexWidget>
  );

  if (wide) {
    return (
      <Card look={look} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginRight: 10 }}>
          <Label look={look} text={`NEXT UP · ${left} left`} size={11.5} weight="800" color={look.accent} />
          <Label look={look} text={next.taskName} size={17} weight="700" lines={1} />
          <Label look={look} text={when} size={12.5} color={overdue ? look.danger : look.sub} />
        </FlexWidget>
        {button}
      </Card>
    );
  }

  return (
    <Card look={look}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <Label look={look} text="NEXT UP" size={11.5} weight="800" color={look.accent} flex={1} />
        <Chip look={look} text={`${left} left`} />
      </FlexWidget>
      <FlexWidget clickAction="OPEN_APP" style={{ flex: 1, width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
        <Label look={look} text={next.taskName} size={18} weight="800" lines={size.height > 170 ? 3 : 2} />
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
          <SvgWidget svg={clockSvg(overdue ? look.danger : look.sub, 12)} style={{ width: 12, height: 12, marginRight: 4 }} />
          <Label look={look} text={when} size={12.5} color={overdue ? look.danger : look.sub} />
        </FlexWidget>
      </FlexWidget>
      {button}
    </Card>
  );
}

// Progress: a big ring with today's share done, plus the week's score.
export function ProgressWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board || !data.meId) return <Notice look={look} title="Loading…" />;
  const { me } = membersOf(data);
  const done = me?.done ?? 0;
  const total = me?.total ?? 0;
  const pct = total ? Math.round((100 * done) / total) : 0;
  const streak = data.board.sharedStreak;
  const wide = size.width > size.height * 1.6;
  const ring = Math.max(56, Math.min(wide ? size.height - PAD * 2 : size.height - PAD * 2 - 44 * look.scale, wide ? 140 : size.width - PAD * 2));
  const stroke = Math.max(7, Math.round(ring / 9));
  const text = (
    <FlexWidget style={{ flexDirection: 'column', alignItems: wide ? 'flex-start' : 'center', ...(wide ? { flex: 1, marginLeft: 14 } : { marginTop: 6 }) }}>
      <Label look={look} text={total ? `${done} of ${total} today` : 'Nothing today'} weight="700" size={15} align={wide ? 'left' : 'center'} />
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Label look={look} text={`Week ${me?.weeklyXp ?? 0} pts`} size={12.5} color={look.sub} />
        {streak > 0 ? <SvgWidget svg={flameSvg(look.warn, 12)} style={{ width: 12, height: 12, marginLeft: 6 }} /> : null}
        {streak > 0 ? <Label look={look} text={` ${streak}`} size={12.5} color={look.sub} /> : null}
      </FlexWidget>
    </FlexWidget>
  );
  return (
    <Card look={look} style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center' }}>
      <Ring look={look} fraction={total ? done / total : 0} color={look.accent} size={ring} stroke={stroke} center={`${pct}%`} centerSize={Math.max(15, ring / 4.2)} />
      {text}
    </Card>
  );
}

// Together: both of you side by side — rings, names, week scores.
export function TogetherWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board || !data.meId) return <Notice look={look} title="Loading…" />;
  const { me, partner } = membersOf(data);
  const people = [me, partner].filter(Boolean) as Member[];
  const showHeader = size.height >= 150;
  const ring = Math.max(44, Math.min(size.height - PAD * 2 - (showHeader ? 34 : 0) - 36 * look.scale, (size.width - PAD * 2) / 2 - 70, 110));
  const horizontal = size.width >= 250;
  const last = data.board.feed[0];
  return (
    <Card look={look}>
      {showHeader ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          <Label look={look} text="Today together" weight="800" size={16} flex={1} />
          {data.board.sharedStreak > 0 ? <SvgWidget svg={flameSvg(look.warn, 14)} style={{ width: 14, height: 14, marginRight: 4 }} /> : null}
          {data.board.sharedStreak > 0 ? <Label look={look} text={`${data.board.sharedStreak} days`} size={12.5} color={look.sub} /> : null}
        </FlexWidget>
      ) : null}
      <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
        {people.map((m) => {
          const color = colorOf(data, m.userId, look);
          return (
            <FlexWidget key={m.userId} style={{ flexDirection: horizontal ? 'row' : 'column', alignItems: 'center' }}>
              <Ring look={look} fraction={m.total ? m.done / m.total : 0} color={color} size={ring} stroke={Math.max(6, Math.round(ring / 9))} center={`${m.done}/${m.total}`} centerSize={Math.max(13, ring / 4)} />
              <FlexWidget style={{ flexDirection: 'column', alignItems: horizontal ? 'flex-start' : 'center', ...(horizontal ? { marginLeft: 10 } : { marginTop: 4 }) }}>
                <Label look={look} text={m.userId === data.meId ? 'You' : m.name} weight="800" size={15} color={color} />
                <Label look={look} text={`Week ${m.weeklyXp} pts`} size={12.5} color={look.sub} />
              </FlexWidget>
            </FlexWidget>
          );
        })}
      </FlexWidget>
      {showHeader && last ? (
        <Label look={look} text={`${last.status === 'done' ? '✓' : last.status === 'excused' ? '–' : '✗'} ${last.name}: ${last.taskName}`} size={12} color={look.sub} />
      ) : null}
    </Card>
  );
}

export function DuelWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board) return <Notice look={look} title="Loading…" />;
  const { members } = membersOf(data);
  const inner = size.width - PAD * 2;
  const compact = size.height < 100;
  const owed = data.board.members.flatMap((m) => m.pendingRewards.map((r) => `${m.name} owes: ${r}`));
  const max = data.board.rules.startXp ?? 100;
  const leader = [...members].sort((a, b) => b.weeklyXp - a.weeklyXp)[0];
  const tie = members.length === 2 && members[0].weeklyXp === members[1].weeklyXp;
  const barWidth = Math.max(40, inner - 150 * look.scale);
  return (
    <Card look={look} style={{ justifyContent: 'center' }}>
      {compact ? null : (
        <Header look={look} title="Weekly duel" subtitle={tie ? `Tied · ${data.board.daysLeftInWeek}d left` : `${leader?.name ?? ''} leads · ${data.board.daysLeftInWeek}d left`} />
      )}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', ...(compact ? {} : { marginTop: 6 }) }}>
        {members.map((m, i) => {
          const color = colorOf(data, m.userId, look);
          return (
            <FlexWidget key={m.userId} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: i ? (compact ? 4 : 8) : 0 }}>
              <FlexWidget style={{ width: Math.round(70 * look.scale) }}>
                <Label look={look} text={m.name} weight="800" size={15} color={color} />
              </FlexWidget>
              <Bar fraction={Math.max(0, m.weeklyXp) / max} color={color} track={look.track} width={barWidth} height={compact ? 8 : 10} />
              <FlexWidget style={{ flex: 1, alignItems: 'flex-end' }}>
                <Label look={look} text={`${m.weeklyXp}`} weight="800" size={15} />
              </FlexWidget>
            </FlexWidget>
          );
        })}
      </FlexWidget>
      {!compact && owed.length ? <FlexWidget style={{ marginTop: 6 }}><Label look={look} text={`🚨 ${owed[0]}`} size={12.5} color={look.danger} /></FlexWidget> : null}
    </Card>
  );
}

export function PartnerWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board) return <Notice look={look} title="Loading…" />;
  const { partner } = membersOf(data);
  if (!partner) return <Notice look={look} title="No partner yet" />;
  const color = colorOf(data, partner.userId, look);
  const last = data.board.feed.find((f) => f.userId === partner.userId);
  const lastText = last ? `${last.status === 'done' ? '✓' : last.status === 'excused' ? '–' : '✗'} ${last.taskName}` : 'Nothing ticked yet today';
  const ring = Math.round(Math.min(56, Math.max(40, size.height - PAD * 2)) * Math.min(1.1, look.scale));
  const listH = size.height - PAD * 2 - ring - 8;
  return (
    <Card look={look}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <Ring look={look} fraction={partner.total ? partner.done / partner.total : 0} color={color} size={ring} stroke={6} center={`${partner.done}/${partner.total}`} centerSize={ring / 4} />
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 10 }}>
          <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center' }}>
            <Label look={look} text={partner.name} weight="800" size={16} color={color} flex={1} />
            <Chip look={look} text={`Week ${partner.weeklyXp} pts`} color={color} bg={look.faint} />
          </FlexWidget>
          <Label look={look} text={lastText} size={12.5} color={look.sub} />
        </FlexWidget>
      </FlexWidget>
      {listH >= rowHeight(look) ? (
        <FlexWidget style={{ marginTop: 8 }}>
          <TaskList list={sortForList(partner.items)} look={look} mine={false} today={data.board.today} color={color} height={listH} emptyTitle="Nothing scheduled" />
        </FlexWidget>
      ) : null}
    </Card>
  );
}

export function WeekWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board) return <Notice look={look} title="Loading…" />;
  const inner = size.width - PAD * 2;
  const tall = size.height >= 150;
  const cell = Math.max(14, Math.min(tall ? 34 : 28, Math.floor((size.height - PAD * 2 - (tall ? 70 : 16)) * 0.9), Math.floor((inner * (tall ? 1 : 0.6)) / 7) - 4));
  const goalWidth = tall ? inner : Math.max(60, inner - (cell + 4) * 7 - 12);
  const streak = data.board.sharedStreak;
  const info = (
    <FlexWidget style={{ flexDirection: 'column', ...(tall ? { width: 'match_parent', marginTop: 8 } : { flex: 1, marginLeft: 8 }) }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <SvgWidget svg={flameSvg(streak > 0 ? look.warn : look.sub, 12)} style={{ width: 12, height: 12, marginRight: 4 }} />
        <Label look={look} text={`${streak} together · ${data.board.daysLeftInWeek}d left`} size={12.5} color={look.sub} />
      </FlexWidget>
      <GoalLine data={data} look={look} width={goalWidth} />
    </FlexWidget>
  );
  return (
    <Card look={look} style={{ justifyContent: 'center' }}>
      {tall ? <Header look={look} title="This week" subtitle="Each day split between you" /> : null}
      <FlexWidget style={{ width: 'match_parent', flexDirection: tall ? 'column' : 'row', alignItems: tall ? 'flex-start' : 'center', ...(tall ? { marginTop: 6 } : {}) }}>
        <WeekCells data={data} look={look} cell={cell} />
        {info}
      </FlexWidget>
    </Card>
  );
}

export function MonthWidget({ data, size, look }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  const month = data.month;
  if (!month) return <Notice look={look} title="Loading…" />;
  const [a, b] = month.members;
  const first = month.days[0]?.date ?? month.today;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday-first grid
  const cells: (DaySummary | null)[] = [...Array(lead).fill(null), ...month.days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const gap = 4;
  const headerH = Math.round(44 * look.scale);
  const cell = Math.max(10, Math.min(
    Math.floor((size.width - PAD * 2 - gap * 6) / 7),
    Math.floor((size.height - PAD * 2 - headerH - 16 - gap * (weeks.length - 1)) / weeks.length),
  ));
  const d = new Date(`${first}T00:00:00Z`);
  return (
    <Card look={look}>
      <Header look={look} title={`${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`} subtitle={`◤ ${a?.name ?? ''}   ◢ ${b?.name ?? ''}`} />
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'center', marginTop: 4 }}>
        {DAY_LETTERS.map((l, i) => (
          <FlexWidget key={i} style={{ width: cell, marginLeft: i ? gap : 0, alignItems: 'center' }}>
            <Label look={look} text={l} size={10.5} color={look.sub} />
          </FlexWidget>
        ))}
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', alignItems: 'center', marginTop: 2 }}>
        {weeks.map((week, wi) => (
          <FlexWidget key={wi} style={{ flexDirection: 'row', marginTop: wi ? gap : 0 }}>
            {week.map((day, di) => (
              <FlexWidget key={di} style={{ width: cell, height: cell, marginLeft: di ? gap : 0 }}>
                {day ? (
                  <SvgWidget
                    svg={splitCellSvg(stateColor(day, a?.userId, look), stateColor(day, b?.userId, look), cell, day.date === month.today ? look.text : undefined)}
                    style={{ width: cell, height: cell }}
                  />
                ) : null}
              </FlexWidget>
            ))}
          </FlexWidget>
        ))}
      </FlexWidget>
    </Card>
  );
}

// Everything at once: the duel, both checklists side by side, the week,
// savings and the next deadline. Sections drop away as the widget shrinks.
export function BoardWidget({ data, size, look, prefs }: P) {
  if (data.loggedOut) return <Notice look={look} title="Lizen" body="Open the app to log in" />;
  if (!data.board || !data.meId) return <Notice look={look} title="Loading…" />;
  const board = data.board;
  const { me, partner } = membersOf(data);
  // Left column is always you, right is your partner: the score headers must
  // follow the same order as the task lists below them, not the server's
  // member order (Aj first), or Lily sees her list under Aj's name.
  const columns = [me, partner].filter((m): m is Member => !!m);
  const inner = size.width - PAD * 2;
  const col = (inner - 12) / 2;
  const showWeek = size.height >= 320;
  const showFooter = size.height >= 420;
  const max = board.rules.startXp ?? 100;
  const fixed = 54 * look.scale + 50 + 26 + (showWeek ? 56 : 0) + (showFooter ? 52 : 0);
  const rows = Math.max(1, Math.floor((size.height - PAD * 2 - fixed) / rowHeight(look)));
  const next = board.deadlines[0];
  const status = statusLine(data);
  const mine = visible(sortForList(myOpenList(board, data.meId)), prefs);
  const theirs = visible(sortForList(partner?.items ?? []), prefs);
  return (
    <Card look={look}>
      <Header look={look} title="Lizen" subtitle={status || `${dateLabel(board.today)} · ${board.daysLeftInWeek}d left in the week`} add />
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', marginTop: 8 }}>
        {columns.map((m, i) => {
          const color = colorOf(data, m.userId, look);
          return (
            <FlexWidget key={m.userId} style={{ width: col, flexDirection: 'column', marginLeft: i ? 12 : 0 }}>
              {/* A text's own flex is ignored on some phones, so the name sits
                  in a stretching box that pushes the points to the right. */}
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center' }}>
                <FlexWidget style={{ flex: 1 }}>
                  <Label look={look} text={m.userId === data.meId ? 'You' : m.name} weight="800" size={14} color={color} />
                </FlexWidget>
                <FlexWidget style={{ marginLeft: 6 }}>
                  <Label look={look} text={`${m.weeklyXp} pts`} weight="800" size={14} />
                </FlexWidget>
              </FlexWidget>
              <FlexWidget style={{ marginTop: 4 }}><Bar fraction={Math.max(0, m.weeklyXp) / max} color={color} track={look.track} width={col} height={6} /></FlexWidget>
            </FlexWidget>
          );
        })}
      </FlexWidget>
      <FlexWidget style={{ width: 'match_parent', flex: 1, flexDirection: 'row', marginTop: 10 }}>
        <FlexWidget style={{ width: col, flexDirection: 'column' }}>
          <Label look={look} text={`Today · ${me?.done ?? 0}/${me?.total ?? 0}`} weight="700" size={12.5} color={look.sub} />
          <ShortList list={mine} look={look} mine today={board.today} color={look.accent} rows={rows} />
        </FlexWidget>
        <FlexWidget style={{ width: col, flexDirection: 'column', marginLeft: 12 }}>
          <Label look={look} text={`${partner?.name ?? ''} · ${partner?.done ?? 0}/${partner?.total ?? 0}`} weight="700" size={12.5} color={look.sub} />
          <ShortList list={theirs} look={look} mine={false} today={board.today} color={look.partner} rows={rows} />
        </FlexWidget>
      </FlexWidget>
      {showWeek ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
          <WeekCells data={data} look={look} cell={28} />
          <FlexWidget style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
            <SvgWidget svg={flameSvg(board.sharedStreak > 0 ? look.warn : look.sub, 12)} style={{ width: 12, height: 12, marginRight: 4 }} />
            <Label look={look} text={`${board.sharedStreak} together`} size={12.5} color={look.sub} />
          </FlexWidget>
        </FlexWidget>
      ) : null}
      {showFooter ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <GoalLine data={data} look={look} width={col} />
          <FlexWidget style={{ width: col, marginLeft: 12, alignItems: 'flex-end' }}>
            <Label look={look} text={next ? `📅 ${next.name} · ${next.daysLeft === 0 ? 'today' : `${next.daysLeft}d`}` : 'No deadlines soon'} size={12.5} color={next && next.daysLeft <= 2 ? look.danger : look.sub} />
          </FlexWidget>
        </FlexWidget>
      ) : null}
    </Card>
  );
}

// Only the preview on the Widgets screen; the real one is native (Habits.kt).
export function HabitWidget({ data, look }: P) {
  const { me } = membersOf(data);
  const o = me?.items.find((i) => i.status === 'done') ?? me?.items[0];
  const done = o?.status === 'done';
  const streak = data.streak ?? 0;
  return (
    <Card look={look} style={{ alignItems: 'center', justifyContent: 'center', padding: 6 }}>
      <SvgWidget svg={checkSvg(done ? 'done' : 'todo', look.accent, look.track, look.onAccent, 48)} style={{ width: 48, height: 48 }} />
      <FlexWidget style={{ marginTop: 4 }}><Label look={look} text={o?.taskName ?? 'One task'} size={11} weight="700" align="center" /></FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
        <SvgWidget svg={flameSvg(streak ? look.warn : look.sub, 13)} style={{ width: 13, height: 13 }} />
        <Label look={look} text={` ${streak}`} size={12} weight="700" />
      </FlexWidget>
    </Card>
  );
}

export const WIDGETS = {
  Habit: HabitWidget,
  Today: TodayWidget,
  Next: NextWidget,
  Progress: ProgressWidget,
  Together: TogetherWidget,
  Board: BoardWidget,
  Duel: DuelWidget,
  Partner: PartnerWidget,
  Week: WeekWidget,
  Month: MonthWidget,
} as const;

export type WidgetName = keyof typeof WIDGETS;

// Names, descriptions and sizes, shared by the Widgets screen (previews and
// "add to home screen") and kept in step with app.json.
export const WIDGET_INFO: Record<WidgetName, { label: string; description: string; width: number; height: number }> = {
  Habit: { label: 'One task', description: 'One square for one task, with its streak. Tap it to tick. Make it wider for the streak graph', width: 96, height: 104 },
  Today: { label: 'My today', description: 'Your checklist — tap a circle to tick it', width: 320, height: 250 },
  Next: { label: 'Next up', description: 'The one thing to do now, with a big Done button', width: 160, height: 160 },
  Progress: { label: 'Progress', description: "Today's ring and this week's score", width: 160, height: 160 },
  Together: { label: 'Together', description: 'Both of your days side by side', width: 320, height: 130 },
  Board: { label: 'Everything', description: 'Scores, both checklists, the week and savings', width: 320, height: 440 },
  Duel: { label: 'Weekly duel', description: "Both weekly scores and who's ahead", width: 320, height: 120 },
  Partner: { label: 'Partner', description: "Your partner's day and what they just did", width: 320, height: 200 },
  Week: { label: 'Week', description: 'This week for both of you, plus savings', width: 320, height: 110 },
  Month: { label: 'Month', description: 'The month, each day split between you', width: 320, height: 280 },
};
