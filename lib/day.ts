import { ATTENDANCES, BILLABLE, CHOIR_INSTRUMENT, DAYS, type Attendance, type PaymentTrack } from './constants';
import { fmt, hhmm, toMin } from './time';
import {
  isTimed, type Choir, type Contact, type DayLesson, type DayStats, type Enrollment, type Lesson, type TeacherExtra, type TeacherGapMark,
} from './types';

/** שורה בסגירת יום (מה שנשמר במסד, בלי מזהה) */
export type DayRow = {
  lesson_id: number | null; student_id: number; instrument_id: number | null;
  start_time: string | null; room_id: number | null; attendance: Attendance; notes: string;
  /** מילוי מקום: מי לימד/ה בפועל. null = המורה הקבוע/ה */
  substitute_id: number | null;
  /** משולם למורה על השיעור? null = לפי הכלל (teacherPaidByRule) */
  teacher_paid: boolean | null;
  /** שיעור בזוג (מכל 4, הרביעי חינם) */
  pair: boolean;
  /** העברה חד-פעמית: מאיזה יום ומאיזה/ו מורה השיעור הועבר ליום הזה */
  moved_from: string | null;
  moved_from_teacher: number | null;
  /** מפגש מקהלה: כל תלמידה בשורה משלה. null = שיעור רגיל */
  choir_id: number | null;
};

/** מקהלה במערכת הקבועה: מי המורה, מתי ואיפה, ומי התלמידות */
export type ChoirSlot = {
  choir_id: number; teacher_id: number; weekday: number; start_time: string; room_id: number;
  instrument_id: number | null; student_ids: number[];
};

/** המקהלות של המערכת הקבועה, לסגירת יום */
export function choirSlots(
  { choirs, enrollments, instruments }: { choirs: Choir[]; enrollments: Enrollment[]; instruments: { id: number; name: string }[] },
): ChoirSlot[] {
  const instrumentId = instruments.find((i) => i.name === CHOIR_INSTRUMENT)?.id ?? null;
  return choirs.map((c) => ({
    choir_id: c.id, teacher_id: c.teacher_id, weekday: c.weekday, start_time: c.start_time, room_id: c.room_id,
    instrument_id: instrumentId, student_ids: enrollments.filter((e) => e.choir_id === c.id).map((e) => e.student_id),
  }));
}

/** מחויב/ת על השורה? שיעור: הגיע/ה, או לא הגיע/ה בלי הודעה. מקהלה: רק מי שהגיעה */
export const isBillable = (r: { attendance: Attendance; choir_id?: number | null }) =>
  (r.choir_id ? r.attendance === 'present' : BILLABLE.includes(r.attendance));

/** "2026-10-20" -> 0..6 (ראשון = 0, כמו DAYS) */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

export const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** "2026-10-20" + n ימים */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-10-20" -> "20/10/2026" */
export const dmy = (date: string) => date.split('-').reverse().join('/');

/** שם פרטי ואות ראשונה משם המשפחה: "משה כ'" */
export function shortName(p: { first_name: string; last_name: string } | null | undefined): string {
  if (!p) return '';
  const initial = p.last_name.trim().charAt(0);
  return initial ? `${p.first_name.trim()} ${initial}'` : p.first_name.trim();
}

const digits = (phone: string) => phone.replace(/\D/g, '');

/** טלפון אחד לתלמיד/ה: עדיפות לפלאפון (05...), ובתוך זה לאיש הקשר הראשי */
export function mobilePhone(contacts: Contact[]): string {
  const withPhone = contacts.filter((c) => digits(c.phone))
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const mobile = withPhone.find((c) => /^(05|9725)/.test(digits(c.phone)));
  return (mobile ?? withPhone[0])?.phone ?? '';
}

const byTime = (a: DayRow, b: DayRow) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99');

/** ברירת המחדל של היום: השיעורים הקבועים של המורה ביום הזה בשבוע, והמקהלות שלו/ה (כל תלמידה בשורה) */
export function scheduledRows(lessons: Lesson[], teacherId: number, date: string, choirs: ChoirSlot[] = []): DayRow[] {
  const weekday = weekdayOf(date);
  const base = {
    attendance: 'present' as const, notes: '', substitute_id: null, teacher_paid: null, moved_from: null, moved_from_teacher: null,
  };
  return [
    ...lessons.filter(isTimed).filter((l) => l.teacher_id === teacherId && l.weekday === weekday)
      .map((l) => ({
        ...base, lesson_id: l.id, student_id: l.student_id, instrument_id: l.instrument_id,
        start_time: hhmm(l.start_time), room_id: l.room_id, pair: l.pair ?? false, choir_id: null,
      })),
    ...choirs.filter((c) => c.teacher_id === teacherId && c.weekday === weekday)
      .flatMap((c) => c.student_ids.map((sid) => ({
        ...base, lesson_id: null, student_id: sid, instrument_id: c.instrument_id,
        start_time: hhmm(c.start_time), room_id: c.room_id, pair: false, choir_id: c.choir_id,
      }))),
  ].sort(byTime);
}

/**
 * המורים של היום: מי שיש לו שיעורים קבועים ביום הזה בשבוע, ומי שכבר נשמר או נסגר לו היום.
 * locked = היום נסגר סופית: רק מה שנשמר בו, בלי מערכת השעות של היום (מורים שנוספו למערכת אחרי הסגירה לא נכנסים)
 */
export function dayTeacherIds(
  lessons: Lesson[], saved: DayLesson[], closures: { teacher_id: number }[], date: string, locked = false, choirs: ChoirSlot[] = [],
): Set<number> {
  const weekday = weekdayOf(date);
  return new Set([
    ...(locked ? [] : lessons.filter(isTimed).filter((l) => l.weekday === weekday).map((l) => l.teacher_id)),
    ...(locked ? [] : choirs.filter((c) => c.weekday === weekday && c.student_ids.length).map((c) => c.teacher_id)),
    ...saved.map((d) => d.teacher_id),
    ...closures.map((c) => c.teacher_id),
  ]);
}

/** השורות של מורה ביום: מה שנשמר, ואם לא נשמר כלום - מערכת השעות הקבועה */
export function dayRows(
  saved: DayLesson[], lessons: Lesson[], teacherId: number, date: string, closed: boolean, choirs: ChoirSlot[] = [],
): { rows: DayRow[]; saved: boolean } {
  const mine = saved.filter((d) => d.teacher_id === teacherId && d.lesson_date === date);
  if (!mine.length && !closed) return { rows: scheduledRows(lessons, teacherId, date, choirs), saved: false };
  return {
    saved: true,
    rows: mine.map((d) => ({
      lesson_id: d.lesson_id, student_id: d.student_id, instrument_id: d.instrument_id,
      start_time: d.start_time ? hhmm(d.start_time) : null, room_id: d.room_id, attendance: d.attendance, notes: d.notes,
      substitute_id: d.substitute_id ?? null,
      teacher_paid: d.teacher_paid ?? null,
      pair: d.pair ?? false,
      moved_from: d.moved_from ?? null,
      moved_from_teacher: d.moved_from_teacher ?? null,
      choir_id: d.choir_id ?? null,
    })).sort(byTime),
  };
}

/** בדיקת השורות שהגיעו מהטופס. null = לא תקין */
export function parseRows(json: string, teacherId: number): DayRow[] | null {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!Array.isArray(raw)) return null;
  const id = (v: unknown) => (v == null || v === '' ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);
  const rows: DayRow[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const student = id(r.student_id);
    const [lesson, instrument, room, sub, movedTeacher, choir] =
      [id(r.lesson_id), id(r.instrument_id), id(r.room_id), id(r.substitute_id), id(r.moved_from_teacher), id(r.choir_id)];
    const time = r.start_time ? String(r.start_time) : null;
    const movedFrom = r.moved_from ? String(r.moved_from) : null;
    const attendance = ATTENDANCES.find((a) => a === r.attendance);
    if (!student || [lesson, instrument, room, sub, movedTeacher, choir].some((v) => Number.isNaN(v)) || !attendance) return null;
    if (time && !/^\d{2}:\d{2}$/.test(time)) return null;
    if (movedFrom && !validDate(movedFrom)) return null;
    rows.push({
      lesson_id: lesson, student_id: student, instrument_id: instrument, start_time: time, room_id: room,
      attendance, notes: String(r.notes ?? '').trim().slice(0, 500),
      // המורה הקבוע/ה לא ממלא/ת מקום של עצמו/ה
      substitute_id: sub === teacherId ? null : sub,
      teacher_paid: typeof r.teacher_paid === 'boolean' ? r.teacher_paid : null,
      pair: r.pair === true,
      moved_from: movedFrom,
      moved_from_teacher: movedFrom ? movedTeacher : null,
      choir_id: choir,
    });
  }
  return rows;
}

// ---- העברה חד-פעמית ----

/** "יום שני 02/11" */
export const dayLabel = (date: string) => `יום ${DAYS[weekdayOf(date)]} ${dmy(date).slice(0, 5)}`;

/**
 * העברה חד-פעמית של תלמיד/ה מיום (ומורה) אחד לאחר: השורה יוצאת מהיום המקורי ונכנסת ליום החדש,
 * עם מאיפה היא הועברה. לא משנה את מערכת השעות הקבועה. מחזיר הודעת שגיאה, או את שני הימים החדשים
 */
export function moveRow(
  { fromRows, toRows, studentId, fromDate, fromTeacher, toDate, toTeacher, toTime, toRoom }: {
    fromRows: DayRow[]; toRows: DayRow[]; studentId: number; fromDate: string; fromTeacher: number;
    toDate: string; toTeacher: number; toTime: string | null; toRoom: number | null;
  },
): { from: DayRow[]; to: DayRow[] } | string {
  if (fromDate === toDate && fromTeacher === toTeacher) return 'זה אותו יום ואותו/ה מורה. לשינוי שעה אפשר לשנות את השעה בשורה ולשמור';
  const row = fromRows.find((r) => r.student_id === studentId);
  if (!row) return 'התלמיד/ה כבר לא ביום הזה';
  if (toRows.some((r) => r.student_id === studentId)) return 'התלמיד/ה כבר רשום/ה ביום שאליו מעבירים';
  // העברה של שיעור שכבר הועבר: זוכרים את היום המקורי
  const origin = row.moved_from ? { date: row.moved_from, teacher: row.moved_from_teacher } : { date: fromDate, teacher: fromTeacher };
  const back = origin.date === toDate && origin.teacher === toTeacher;
  return {
    from: fromRows.filter((r) => r !== row),
    to: [...toRows, {
      // ביום אחר אין את בן/בת הזוג ואת ממלא/ת המקום
      ...row, start_time: toTime, room_id: toRoom, attendance: 'present' as const, teacher_paid: null, substitute_id: null, pair: false,
      // חזרה ליום המקורי = כאילו לא הועבר
      moved_from: back ? null : origin.date, moved_from_teacher: back ? null : origin.teacher,
    }].sort(byTime),
  };
}

/**
 * תלמידים בלי מסלול תשלום, בשיעורים שמחייבים (הגיע/ה, לא הגיע/ה בלי הודעה):
 * אי אפשר לחייב אותם, ולכן אי אפשר לסגור את היום עד שמעדכנים להם מסלול
 */
export function unknownTrackStudents(
  rows: (Pick<DayRow, 'student_id' | 'attendance'> & { choir_id?: number | null })[],
  track: (studentId: number) => PaymentTrack | undefined,
): number[] {
  return [...new Set(rows.filter((r) => isBillable(r) && (track(r.student_id) ?? 'unknown') === 'unknown')
    .map((r) => r.student_id))];
}

// ---- סגירה סופית של היום ----

/** התאריך היום בישראל (השרת ב-UTC) */
export const israelToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

/**
 * ימים שעבר עליהם יום שלם מאז שנגמרו (24 שעות אחרי חצות של סוף היום) ועוד לא נסגרו סופית:
 * נסגרים אוטומטית. from = מתי הסגירה האוטומטית התחילה
 */
export function overdueDates(candidates: string[], locked: Set<string>, from: string, today: string): string[] {
  const last = addDays(today, -2);
  return [...new Set(candidates)].filter((d) => d >= from && d <= last && !locked.has(d)).sort();
}

/** תמונת מצב של יום: כמה תלמידים, נוכחות, מורים, שעות למורים וסכומים */
export function dayStats(
  rows: DayLesson[], extras: Pick<TeacherExtra, 'minutes'>[], charges: { amount: number }[], unbilled: number, lessonMinutes: number,
  /** חורים באמצע היום שמשולמים למורים */
  gapMinutes = 0,
  choirMinutes: Map<number, number> = new Map(),
): DayStats {
  const count = (a: Attendance) => rows.filter((r) => r.attendance === a).length;
  const extraMinutes = extras.reduce((n, e) => n + Number(e.minutes ?? 0), 0);
  return {
    teachers: new Set(rows.map(taughtBy)).size,
    students: new Set(rows.filter((r) => r.attendance === 'present').map((r) => r.student_id)).size,
    lessons: rows.length,
    present: count('present'), absent: count('absent'), excused: count('excused'), cancelled: count('cancelled'),
    substitutes: rows.filter((r) => r.substitute_id).length,
    added: rows.filter((r) => !r.lesson_id).length,
    moved: rows.filter((r) => r.moved_from).length,
    teacherMinutes: taughtMinutes(teacherPaidRows(rows), lessonMinutes, choirMinutes) + extraMinutes + gapMinutes,
    extraMinutes,
    charged: Math.round(charges.reduce((n, c) => n + Number(c.amount), 0)),
    unbilled,
  };
}

// ---- תשלום למורה ----

type PayRow = { attendance: Attendance; start_time: string | null; who: number };
const held = (a: Attendance) => a === 'present' || a === 'absent';

/**
 * הכלל: האם משלמים למורה על שיעור. הגיע/ה או לא הגיע/ה בלי הודעה - כן (המורה היה/תה שם).
 * המורה ביטל/ה - לא. ביטל/ה מראש - רק באמצע היום (יש למורה שיעורים לפני ואחרי, נשאר "חור"),
 * לא בתחילת היום או בסופו (המורה מתחיל/ה מאוחר או מסיים/ת מוקדם)
 */
export function teacherPaidByRule(r: PayRow, day: PayRow[]): boolean {
  if (held(r.attendance)) return true;
  if (r.attendance === 'cancelled' || !r.start_time) return false;
  const times = day.filter((x) => x.who === r.who && held(x.attendance) && x.start_time).map((x) => x.start_time!);
  return times.some((t) => t < r.start_time!) && times.some((t) => t > r.start_time!);
}

/** השיעורים שמשלמים עליהם למורה: מה שסומן ביד, ואם לא סומן - לפי הכלל */
export function teacherPaidRows<T extends DayLesson>(rows: T[]): T[] {
  const pay = (r: DayLesson): PayRow => ({ attendance: r.attendance, start_time: r.start_time, who: taughtBy(r) });
  return rows.filter((r) => r.teacher_paid ?? teacherPaidByRule(pay(r),
    rows.filter((x) => x.lesson_date === r.lesson_date).map(pay)));
}

// ---- חור באמצע היום ----

/** חורים נספרים אוטומטית מהתאריך הזה. לפניו הוסיפו אותם ביד כתוספת זמן, וחישוב אחורה היה משלם פעמיים */
export const GAPS_FROM = '2026-12-17';
/** חור ארוך יותר לא משולם אוטומטית (כנראה הפסקה בין שתי משמרות). אפשר לסמן ביד שמשלמים */
export const GAP_MAX_MINUTES = 60;

type GapRow = Pick<DayLesson, 'teacher_id' | 'substitute_id' | 'lesson_date' | 'start_time' | 'attendance' | 'choir_id'>;
export type TeacherGap = { date: string; start: string; minutes: number; paid: boolean; manual: boolean };
/** choirMinutes: כמה זמן נמשכת כל מקהלה. marks: הסימונים הידניים (0072) */
export type GapOptions = { lessonMinutes: number; choirMinutes: Map<number, number>; marks: TeacherGapMark[] };

export const choirMinutesMap = (choirs: Pick<Choir, 'id' | 'start_time' | 'end_time'>[]) =>
  new Map(choirs.map((c) => [c.id, toMin(c.end_time) - toMin(c.start_time)]));

/**
 * החורים של מורה: זמן ריק, בלי אף תלמיד/ה רשום/ה, בין השיעור הראשון לאחרון שהמורה היה/תה בהם באותו יום.
 * זמן שיש בו שורה (ביטול מראש, ביטול של המורה) לא נכנס לכאן: עליו קובע teacherPaidByRule.
 * גם שיעור של המורה שממלא/ת מקום לימד/ה אינו חור: המורה לא היה/תה שם
 */
export function teacherGaps(rows: GapRow[], teacherId: number, o: GapOptions): TeacherGap[] {
  const out: TeacherGap[] = [];
  const marks = new Map(o.marks.filter((m) => m.teacher_id === teacherId).map((m) => [`${m.lesson_date}:${hhmm(m.start_time)}`, m.paid]));
  const mine = rows.filter((r) => r.start_time && r.lesson_date >= GAPS_FROM && (taughtBy(r) === teacherId || r.teacher_id === teacherId));
  for (const date of [...new Set(mine.map((r) => r.lesson_date))].sort()) {
    const day = mine.filter((r) => r.lesson_date === date).map((r) => {
      const start = toMin(r.start_time!);
      return {
        start, end: start + (r.choir_id ? choirLength(r.choir_id, o.choirMinutes) : o.lessonMinutes),
        there: taughtBy(r) === teacherId && held(r.attendance),
      };
    }).sort((a, b) => a.start - b.start);
    const there = day.filter((r) => r.there);
    if (there.length < 2) continue;
    const last = Math.max(...there.map((r) => r.start));
    let end = there[0].end;
    for (const r of day) {
      if (r.start < there[0].start) { end = Math.max(end, r.end); continue; }
      if (r.start > last) break;
      if (r.start > end) {
        const start = fmt(end);
        const minutes = r.start - end;
        const mark = marks.get(`${date}:${start}`);
        out.push({ date, start, minutes, paid: mark ?? minutes <= GAP_MAX_MINUTES, manual: mark !== undefined });
      }
      end = Math.max(end, r.end);
    }
  }
  return out;
}

export const gapMinutes = (gaps: TeacherGap[]) => gaps.filter((g) => g.paid).reduce((n, g) => n + g.minutes, 0);

// ---- היסטוריה ----

/** שיעור שהמורה היה/תה בו: התלמיד/ה הגיע/ה, או לא הגיע/ה בלי הודעה (המורה חיכה/תה) */
export const TEACHER_PRESENT: Attendance[] = ['present', 'absent'];

/** מי לימד/ה בפועל את השיעור */
export const taughtBy = (d: Pick<DayLesson, 'teacher_id' | 'substitute_id'>) => d.substitute_id ?? d.teacher_id;

export const isClosed = (d: Pick<DayLesson, 'teacher_id' | 'lesson_date'>, closures: { teacher_id: number; lesson_date: string }[]) =>
  closures.some((c) => c.teacher_id === d.teacher_id && c.lesson_date === d.lesson_date);

export type TeacherDay = {
  date: string;
  /** השיעורים שהמורה לימד/ה בפועל (כולל מילוי מקום אצל מורה אחר/ת) */
  lessons: DayLesson[];
  /** כמה מהם משולמים למורה (הגיע/ה, לא הגיע/ה, ביטול מראש באמצע היום, או סימון ידני) */
  held: number;
  /** השיעורים, ועוד חורים משולמים באמצע היום */
  minutes: number;
  gapMinutes: number;
  /** כל היום נסגר */
  closed: boolean;
  /** מורים שהמורה מילא/ה את מקומם ביום הזה */
  substituteFor: number[];
  /** שיעורים קבועים של המורה שמישהו/י אחר/ת לימד/ה */
  replaced: DayLesson[];
};

/** כמה שיעורים לימד/ה בפועל: שיעור בזוג (שתי שורות באותו יום ושעה) נספר פעם אחת, וגם מפגש מקהלה */
export function lessonCount(rows: DayLesson[]): number {
  const pairs = new Set(rows.filter((r) => r.pair && !r.choir_id).map((r) => `${taughtBy(r)}:${r.lesson_date}:${r.start_time}`));
  const choirs = new Set(rows.filter((r) => r.choir_id).map((r) => `${taughtBy(r)}:${r.lesson_date}:${r.choir_id}`));
  return rows.filter((r) => !r.pair && !r.choir_id).length + pairs.size + choirs.size;
}

/** אורך מפגש של מקהלה שכבר לא קיימת במערכת */
const CHOIR_DEFAULT_MINUTES = 60;
const choirLength = (choirId: number, choirMinutes: Map<number, number>) => choirMinutes.get(choirId) ?? CHOIR_DEFAULT_MINUTES;

/** דקות ההוראה של השורות: שיעור (או זוג) לפי lessonMinutes, ומפגש מקהלה פעם אחת לפי האורך המלא שלו */
export function taughtMinutes(rows: DayLesson[], lessonMinutes: number, choirMinutes: Map<number, number>): number {
  const sessions = new Map(rows.filter((r) => r.choir_id).map((r) => [`${taughtBy(r)}:${r.lesson_date}:${r.choir_id}`, r.choir_id!]));
  return lessonCount(rows.filter((r) => !r.choir_id)) * lessonMinutes
    + [...sessions.values()].reduce((n, id) => n + choirLength(id, choirMinutes), 0);
}

/** שעות העבודה של מורה ביום אחד. from / to = null: אין שיעור משולם עם שעה */
export type WorkDay = {
  from: string | null; to: string | null; lessonMinutes: number; gapMinutes: number; extraMinutes: number; total: number;
};

/**
 * כמה המורה עבד/ה ביום: משעת השיעור המשולם הראשון עד סוף האחרון, וסך השעות לשכר (אותו חישוב כמו בדף השכר).
 * rows: כל השורות של היום, של כל המורים (כדי לכלול מילוי מקום אצל מורה אחר/ת)
 */
export function teacherWorkDay(rows: DayLesson[], teacherId: number, o: GapOptions, extraMinutes = 0): WorkDay {
  const paid = teacherPaidRows(rows).filter((r) => taughtBy(r) === teacherId);
  const timed = paid.filter((r) => r.start_time);
  const length = (r: DayLesson) => (r.choir_id ? choirLength(r.choir_id, o.choirMinutes) : o.lessonMinutes);
  const lessonMinutes = taughtMinutes(paid, o.lessonMinutes, o.choirMinutes);
  const gap = gapMinutes(teacherGaps(rows, teacherId, o));
  return {
    from: timed.length ? fmt(Math.min(...timed.map((r) => toMin(r.start_time!)))) : null,
    to: timed.length ? fmt(Math.max(...timed.map((r) => toMin(r.start_time!) + length(r)))) : null,
    lessonMinutes, gapMinutes: gap, extraMinutes, total: lessonMinutes + gap + extraMinutes,
  };
}

/** היסטוריית ימים של מורה, מהחדש לישן */
export function teacherDays(
  rows: DayLesson[], teacherId: number, closures: { teacher_id: number; lesson_date: string }[], lessonMinutes: number,
  gapOptions?: Omit<GapOptions, 'lessonMinutes'>,
): TeacherDay[] {
  const gaps = gapOptions ? teacherGaps(rows, teacherId, { ...gapOptions, lessonMinutes }) : [];
  const dates = [...new Set(rows.map((r) => r.lesson_date))].sort().reverse();
  return dates.map((date) => {
    const ofDay = rows.filter((r) => r.lesson_date === date);
    const lessons = ofDay.filter((r) => taughtBy(r) === teacherId)
      .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'));
    const paid = new Set(teacherPaidRows(ofDay).map((r) => r.id));
    const paidLessons = lessons.filter((r) => paid.has(r.id));
    const held = lessonCount(paidLessons);
    const gap = gapMinutes(gaps.filter((g) => g.date === date));
    return {
      date, lessons, held, minutes: taughtMinutes(paidLessons, lessonMinutes, gapOptions?.choirMinutes ?? new Map()) + gap, gapMinutes: gap,
      closed: lessons.every((r) => isClosed(r, closures)),
      substituteFor: [...new Set(lessons.filter((r) => r.teacher_id !== teacherId).map((r) => r.teacher_id))],
      replaced: ofDay.filter((r) => r.teacher_id === teacherId && r.substitute_id && r.substitute_id !== teacherId),
    };
  }).filter((d) => d.lessons.length || d.replaced.length);
}

/** "90" -> "1:30" */
export const hoursLabel = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** התאריכים שהתלמיד/ה הגיע/ה לשיעור בפועל, רק מימים סגורים, לפי הסדר */
export function attendedDates(rows: DayLesson[], closures: { teacher_id: number; lesson_date: string }[]): string[] {
  return [...new Set(rows.filter((r) => r.attendance === 'present' && isClosed(r, closures)).map((r) => r.lesson_date))].sort();
}
