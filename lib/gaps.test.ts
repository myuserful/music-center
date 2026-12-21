import { describe, expect, it } from 'vitest';
import { gapMinutes, teacherDays, teacherGaps, teacherWorkDay } from './day';
import { teacherPayroll } from './payroll';
import type { DayLesson, TeacherExtra } from './types';

const D = '2026-12-21';
let id = 1;
const row = (time: string | null, r: Partial<DayLesson> = {}): DayLesson => ({
  id: id++, lesson_date: D, teacher_id: 1, student_id: id, lesson_id: null, instrument_id: null, start_time: time,
  room_id: null, attendance: 'present', notes: '', substitute_id: null, teacher_paid: null, pair: false, ...r,
});
const opts = { lessonMinutes: 30, choirMinutes: new Map([[7, 60]]), marks: [] };
const gaps = (rows: DayLesson[], who = 1, o = {}) => teacherGaps(rows, who, { ...opts, ...o }).map((g) => [g.start, g.minutes, g.paid]);

describe('חור באמצע היום', () => {
  it('הדוגמה: 16:15-16:45, חור, ומ-17:15 שוב שיעור', () => {
    expect(gaps([row('16:15:00'), row('17:15:00'), row('17:45:00')])).toEqual([['16:45', 30, true]]);
  });
  it('תחילת היום וסופו לא נספרים, גם אם תלמיד ביטל שם', () => {
    expect(gaps([row('16:15', { attendance: 'excused' }), row('17:15'), row('17:45'), row('18:45', { attendance: 'excused' })])).toEqual([]);
    expect(gaps([row('16:15')])).toEqual([]);
  });
  it('זמן עם תלמיד שביטל או שהמורה ביטל/ה אינו חור (לא נספר פעמיים)', () => {
    expect(gaps([row('16:15'), row('16:45', { attendance: 'excused' }), row('17:15')])).toEqual([]);
    expect(gaps([row('16:15'), row('16:45', { attendance: 'cancelled' }), row('17:15')])).toEqual([]);
  });
  it('חור ארוך משעה לא משולם לבד, וסימון ידני קובע', () => {
    const long = [row('16:00'), row('18:30')];
    expect(gaps(long)).toEqual([['16:30', 120, false]]);
    expect(gaps(long, 1, { marks: [{ teacher_id: 1, lesson_date: D, start_time: '16:30:00', paid: true }] })).toEqual([['16:30', 120, true]]);
    expect(gaps([row('16:15'), row('17:15')], 1, { marks: [{ teacher_id: 1, lesson_date: D, start_time: '16:45:00', paid: false }] })).toEqual([['16:45', 30, false]]);
  });
  it('מקהלה של שעה תופסת שעה', () => {
    expect(gaps([row('16:00', { choir_id: 7 }), row('16:00', { choir_id: 7 }), row('17:00')])).toEqual([]);
  });
  it('מילוי מקום: לא חור אצל המורה הקבוע, ולא אצל מי שלימד בינתיים אצל אחר', () => {
    const rows = [row('16:15'), row('16:45', { substitute_id: 2 }), row('17:15')];
    expect(gaps(rows)).toEqual([]);
    expect(gaps([row('16:15'), row('16:45', { teacher_id: 3, substitute_id: 1 }), row('17:15')])).toEqual([]);
  });
  it('לפני 17.12.2026 לא נספר', () => {
    expect(gaps([row('16:15', { lesson_date: '2026-12-16' }), row('17:15', { lesson_date: '2026-12-16' })])).toEqual([]);
  });
  it('נכנס לשכר ולהיסטוריה רק ביום סגור, ומתריע על תוספת ידנית באותו יום', () => {
    const rows = [row('16:15'), row('17:15')];
    const extras: TeacherExtra[] = [{ id: 1, teacher_id: 1, extra_date: D, minutes: 30, amount: null, reason: 'חור' }];
    const base = { teacherId: 1, month: '2026-12', rows, minWeeklyHours: null, rate: 100, today: '2027-01-10', lessonMinutes: 30, isActiveWeek: () => true };
    const closures = [{ teacher_id: 1, lesson_date: D }];
    expect(teacherPayroll({ ...base, extras: [], closures })).toMatchObject({ gapMinutes: 30, totalMinutes: 90, amount: 150, gapAndExtraDays: [] });
    expect(teacherPayroll({ ...base, extras, closures }).gapAndExtraDays).toEqual([D]);
    expect(teacherPayroll({ ...base, extras: [], closures: [] }).totalMinutes).toBe(0);
    expect(teacherDays(rows, 1, closures, 30, opts)[0]).toMatchObject({ held: 2, minutes: 90, gapMinutes: 30 });
    expect(gapMinutes(teacherGaps(rows, 1, opts))).toBe(30);
  });
  it('שעות היום: מתי התחיל, מתי סיים וסך הכול', () => {
    const rows = [row('16:15', { attendance: 'excused' }), row('16:45'), row('17:45'), row('18:15', { attendance: 'absent' }), row('18:45', { attendance: 'cancelled' })];
    expect(teacherWorkDay(rows, 1, opts, 20)).toEqual({ from: '16:45', to: '18:45', lessonMinutes: 90, gapMinutes: 30, extraMinutes: 20, total: 140 });
    expect(teacherWorkDay([row('16:15', { attendance: 'cancelled' })], 1, opts)).toMatchObject({ from: null, to: null, total: 0 });
    // מילוי מקום אצל מורה אחר/ת נכלל ביום של מי שלימד/ה
    expect(teacherWorkDay([row('16:15'), row('16:45', { teacher_id: 3, substitute_id: 1 })], 1, opts)).toMatchObject({ from: '16:15', to: '17:15', total: 60 });
  });
  it('מקהלה נספרת למורה פעם אחת, לפי האורך המלא שלה, בסגירת יום ובשכר', () => {
    const rows = [row('18:30', { choir_id: 7 }), row('18:30', { choir_id: 7, attendance: 'absent' }), row('19:30')];
    expect(teacherWorkDay(rows, 1, opts)).toMatchObject({ from: '18:30', to: '20:00', total: 90 });
    const closures = [{ teacher_id: 1, lesson_date: D }];
    expect(teacherPayroll({
      teacherId: 1, month: '2026-12', rows, closures, extras: [], minWeeklyHours: null, rate: 100, today: '2027-01-10', lessonMinutes: 30,
      isActiveWeek: () => true, choirMinutes: opts.choirMinutes,
    })).toMatchObject({ totalMinutes: 90, amount: 150 });
    expect(teacherDays(rows, 1, closures, 30, opts)[0]).toMatchObject({ held: 2, minutes: 90 });
  });
});
