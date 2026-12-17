import { isActivityDate } from './activityDays';
import { DAYS, LESSON_MINUTES } from './constants';
import { addDays, dayRows, dayTeacherIds, dmy, weekdayOf, type ChoirSlot, type DayRow } from './day';
import { fmt, hhmm, toMin } from './time';
import { fullName, type Choir, type DayClosure, type DayLesson, type Lesson, type Student, type Teacher } from './types';

/** שורה במערכת של המורה: שיעור, שיעור בזוג, או מפגש מקהלה */
export type ScheduleItem = {
  start: string | null; end: string | null;
  /** שם המקהלה, ריק = שיעור רגיל */
  choir: string;
  students: string[]; room: string;
  /** מילוי מקום: במקום איזה/ו מורה */
  insteadOf: string;
};
/** המערכת של מורה אחד/ת ליום אחד */
export type TeacherSchedule = {
  teacherId: number; date: string;
  /** שעות העבודה בפועל: מתחילת השיעור הראשון עד סוף האחרון */
  start: string | null; end: string | null;
  studentCount: number;
  items: ScheduleItem[];
  /** שיעורים שכבר סומנו שלא יתקיימו */
  cancelled: { start: string | null; student: string }[];
  /** שיעורים של המורה שמורה אחר/ת מלמד/ת ביום הזה */
  replaced: { start: string | null; student: string; by: string }[];
};

/** שולחים רק למורה עם יותר מתלמיד/ה אחד/ת ביום */
export const enoughStudents = (studentCount: number) => studentCount > 1;

type Source = {
  lessons: Lesson[]; choirs: Choir[]; slots: ChoirSlot[]; saved: DayLesson[]; closures: DayClosure[]; locked: boolean;
  teachers: Map<number, Teacher>; students: Map<number, Student>; roomLabel: (id: number | null) => string;
};

/**
 * המערכת של כל מורה ליום אחד, מאותו מקור של סגירת יום (dayTeacherIds + dayRows): מה שנשמר ליום, ואם לא - המערכת הקבועה.
 * כל שיעור הולך למי שמלמד/ת אותו בפועל. בחג/חופשה נספר רק מה שנשמר במיוחד ליום הזה
 */
export function teacherSchedules(src: Source, date: string): TeacherSchedule[] {
  const onlySaved = src.locked || !isActivityDate(date);
  const out = new Map<number, { rows: (DayRow & { regular: number })[]; cancelled: DayRow[]; replaced: DayRow[] }>();
  const of = (id: number) => {
    if (!out.has(id)) out.set(id, { rows: [], cancelled: [], replaced: [] });
    return out.get(id)!;
  };
  for (const id of dayTeacherIds(src.lessons, src.saved, src.closures, date, onlySaved, src.slots)) {
    const closed = onlySaved || src.closures.some((c) => c.teacher_id === id);
    for (const r of dayRows(src.saved, src.lessons, id, date, closed, src.slots).rows) {
      const who = r.substitute_id ?? id;
      if (r.attendance !== 'present') of(who).cancelled.push(r);
      else {
        of(who).rows.push({ ...r, regular: id });
        if (who !== id) of(id).replaced.push(r);
      }
    }
  }

  const name = (id: number) => fullName(src.students.get(id));
  const byStart = (a: { start: string | null }, b: { start: string | null }) => (a.start ?? '99').localeCompare(b.start ?? '99');
  return [...out].filter(([id]) => src.teachers.has(id)).map(([teacherId, t]) => {
    const groups = new Map<string, typeof t.rows>();
    t.rows.forEach((r, i) => {
      const key = r.choir_id ? `choir:${r.choir_id}:${r.start_time}` : r.pair ? `pair:${r.regular}:${r.start_time}` : `row:${i}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    });
    const items = [...groups.values()].map((rows): ScheduleItem => {
      const r = rows[0];
      const choir = r.choir_id ? src.choirs.find((c) => c.id === r.choir_id) : undefined;
      const start = r.start_time;
      const end = !start ? null
        : choir && toMin(choir.end_time) > toMin(start) ? hhmm(choir.end_time) : fmt(toMin(start) + LESSON_MINUTES);
      return {
        start, end, choir: r.choir_id ? choir?.name || 'מקהלה' : '', students: rows.map((x) => name(x.student_id)),
        room: src.roomLabel(r.room_id), insteadOf: r.regular === teacherId ? '' : fullName(src.teachers.get(r.regular)),
      };
    }).sort(byStart);
    const ends = items.flatMap((i) => i.end ?? []).sort();
    return {
      teacherId, date, items, start: items.find((i) => i.start)?.start ?? null, end: ends.at(-1) ?? null,
      studentCount: new Set(t.rows.map((r) => r.student_id)).size,
      cancelled: t.cancelled.map((r) => ({ start: r.start_time, student: name(r.student_id) })).sort(byStart),
      replaced: t.replaced.map((r) => ({ start: r.start_time, student: name(r.student_id), by: fullName(src.teachers.get(r.substitute_id!)) }))
        .sort(byStart),
    };
  }).sort((a, b) => fullName(src.teachers.get(a.teacherId)).localeCompare(fullName(src.teachers.get(b.teacherId)), 'he'));
}

/**
 * יום הלימודים הבא אחרי today: יום פעילות לפי הלוח שיש בו שיעורים קבועים או מקהלה, או יום שנשמרו בו שיעורים במיוחד
 * (savedDates). מדלג על שישי, שבת, חגים וחופשות. null = אין עוד בחודשיים הקרובים
 */
export function nextStudyDate(today: string, lessons: Lesson[], slots: ChoirSlot[], savedDates: string[]): string | null {
  for (let i = 1; i <= 60; i++) {
    const d = addDays(today, i);
    if (savedDates.includes(d) || (isActivityDate(d) && dayTeacherIds(lessons, [], [], d, false, slots).size)) return d;
  }
  return null;
}

const fullDay = (date: string) => `יום ${DAYS[weekdayOf(date)]} ${dmy(date)}`;
const range = (a: string | null, b: string | null) => (a && b ? `${a}-${b}` : 'בלי שעה');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const students = (n: number) => (n === 1 ? 'תלמיד/ה אחד/ת' : `${n} תלמידים`);

/** המייל למורה: נושא, טקסט פשוט, ואותו תוכן ב-HTML מימין לשמאל */
export function scheduleMail(s: TeacherSchedule, firstName: string): { subject: string; text: string; html: string } {
  const day = fullDay(s.date);
  const rooms = [...new Set(s.items.map((i) => i.room))];
  const oneRoom = rooms.length === 1 ? rooms[0] : '';
  const what = (i: ScheduleItem) => [
    i.choir ? `מקהלה ${i.choir.replace(/^מקהלת?\s+/, '')} (${i.students.length}): ${i.students.join(', ')}`
      : `${i.students.join(' + ')}${i.students.length > 1 ? ' (שיעור בזוג)' : ''}`,
    i.insteadOf && `מילוי מקום של ${i.insteadOf}`,
    !oneRoom && i.room,
  ].filter(Boolean).join(' · ');

  const intro = s.items.length
    ? [`שעות העבודה: ${range(s.start, s.end)}`, students(s.studentCount), oneRoom && `חדר: ${oneRoom}`].filter((x): x is string => !!x)
    : ['אין לך שיעורים ביום הזה.'];
  const notes = [
    { title: 'שיעורים שלא יתקיימו:', lines: s.cancelled.map((c) => [c.start, c.student].filter(Boolean).join(' ')) },
    { title: 'שיעורים שלך במילוי מקום:', lines: s.replaced.map((r) => `${[r.start, r.student].filter(Boolean).join(' ')} (${r.by})`) },
  ].filter((n) => n.lines.length);
  const hello = `שלום ${firstName},`;
  const title = `המערכת שלך ל${day}`;

  const text = [
    hello, '', title, ...intro, '',
    ...(s.items.length ? [...s.items.map((i) => `${range(i.start, i.end)}  ${what(i)}`), ''] : []),
    ...notes.flatMap((n) => [n.title, ...n.lines, '']),
    'בברכה,', 'מקצב',
  ].join('\n');

  const cell = 'padding:8px 10px;border-bottom:1px solid #dde2ee;text-align:right;vertical-align:top';
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d2340;text-align:right">`
    + `<p style="margin:0 0 12px">${esc(hello)}</p><p style="margin:0 0 4px;font-size:18px"><strong>${esc(title)}</strong></p>`
    + intro.map((l) => `<p style="margin:0">${esc(l)}</p>`).join('')
    + (s.items.length ? `<table dir="rtl" style="border-collapse:collapse;margin:14px 0;width:100%;max-width:560px">${s.items.map((i) =>
      `<tr><td style="${cell};white-space:nowrap;width:110px"><strong>${esc(range(i.start, i.end))}</strong></td><td style="${cell}">${esc(what(i))}</td></tr>`).join('')}</table>` : '<br>')
    + notes.map((n) => `<p style="margin:0 0 12px"><strong>${esc(n.title)}</strong><br>${n.lines.map(esc).join('<br>')}</p>`).join('')
    + '<p style="margin:12px 0 0">בברכה,<br>מקצב</p></div>';
  return { subject: `המערכת שלך ל${day}`, text, html };
}
