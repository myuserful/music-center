import { describe, expect, it } from 'vitest';
import type { DayRow } from './day';
import { freeSlots, makeupChanges } from './makeup';
import type { MakeupRequest } from './types';

const row = (student_id: number, start_time: string, patch: Partial<DayRow> = {}): DayRow => ({
  lesson_id: student_id, student_id, instrument_id: 1, start_time, room_id: null, attendance: 'present', notes: '',
  substitute_id: null, teacher_paid: null, pair: false, moved_from: null, moved_from_teacher: null, choir_id: null, ...patch,
});
const req = (id: number, student_id: number, patch: Partial<MakeupRequest> = {}): MakeupRequest => ({
  id, student_id, teacher_id: 7, missed_date: '2026-12-01', notes: '', done_date: null, created_at: '', ...patch,
});

describe('freeSlots', () => {
  const scheduled = [row(1, '16:00'), row(2, '16:30'), row(3, '17:00')];
  it('אין מקום פנוי כשכולם מגיעים', () => {
    expect(freeSlots(scheduled, scheduled)).toEqual([]);
  });
  it('מי שביטל/ה מראש או שהמורה ביטל/ה מפנה מקום, מי שלא הגיע/ה לא', () => {
    const rows = [row(1, '16:00', { attendance: 'excused' }), row(2, '16:30', { attendance: 'absent' }), row(3, '17:00', { attendance: 'cancelled' })];
    expect(freeSlots(scheduled, rows)).toEqual(['16:00', '17:00']);
  });
  it('מי שהוסר/ה מהיום או הועבר/ה מפנה מקום', () => {
    expect(freeSlots(scheduled, [row(1, '16:00'), row(3, '17:00')])).toEqual(['16:30']);
  });
  it('מקום שמישהו/י אחר/ת כבר תפס/ה לא פנוי', () => {
    expect(freeSlots(scheduled, [row(1, '16:00'), row(3, '17:00'), row(9, '16:30', { lesson_id: null })])).toEqual([]);
  });
  it('מקהלה לא נחשבת מקום פנוי', () => {
    expect(freeSlots([row(5, '18:00', { choir_id: 2, lesson_id: null })], [])).toEqual([]);
  });
});

describe('makeupChanges', () => {
  const date = '2026-12-10';
  it('תלמיד/ה שנוסף/ה ליום והגיע/ה: הבקשה הוותיקה מושלמת', () => {
    // השורה שנוספה מקושרת לשיעור הקבוע של התלמיד/ה (בשביל החיוב), אבל הוא לא ביום הזה
    const rows = [row(1, '16:00'), row(4, '16:30')];
    const reqs = [req(10, 4, { missed_date: '2026-12-03' }), req(11, 4, { missed_date: '2026-11-26' })];
    expect(makeupChanges(reqs, rows, 7, date, new Set([1]))).toEqual({ done: [11], undone: [] });
  });
  it('לא משלים: שורה מהמערכת הקבועה, העברה, לא הגיע/ה, מורה אחר/ת, או החסיר/ה באותו יום', () => {
    const rows = [
      row(1, '16:00'),
      row(2, '16:30', { lesson_id: null, moved_from: '2026-12-08' }),
      row(3, '17:00', { lesson_id: null, attendance: 'absent' }),
      row(4, '17:30', { lesson_id: null }),
      row(5, '18:00', { lesson_id: null }),
    ];
    const reqs = [req(1, 1), req(2, 2), req(3, 3), req(4, 4, { teacher_id: 8 }), req(5, 5, { missed_date: date })];
    expect(makeupChanges(reqs, rows, 7, date, new Set([1]))).toEqual({ done: [], undone: [] });
  });
  it('השלמה שכבר נשמרה ביום הזה נשארת, ואם השורה הוסרה - חוזרת להמתנה', () => {
    const reqs = [req(1, 4, { done_date: date }), req(2, 4), req(3, 6, { done_date: date })];
    expect(makeupChanges(reqs, [row(4, '16:00', { lesson_id: null })], 7, date, new Set())).toEqual({ done: [], undone: [3] });
  });
});
