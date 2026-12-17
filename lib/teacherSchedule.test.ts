import { describe, expect, it } from 'vitest';
import type { ChoirSlot } from './day';
import { enoughStudents, nextStudyDate, scheduleMail, teacherSchedules } from './teacherSchedule';
import type { Choir, DayLesson, Lesson, Student, Teacher } from './types';

// 2026-10-20 = יום שלישי, יום פעילות. 2026-12-20 = י' בטבת (יום ראשון)
const DATE = '2026-10-20';
const lesson = (id: number, start: string, extra: Partial<Lesson> = {}): Lesson => ({
  id, student_id: id * 10, teacher_id: 1, instrument_id: 5, room_id: 3, weekday: 2, start_time: start, status: 'confirmed', notes: '',
  at_home: false, home_slot: null, pair: false, ...extra,
});
const saved = (student: number, start: string | null, extra: Partial<DayLesson> = {}): DayLesson => ({
  id: student, lesson_date: DATE, teacher_id: 1, student_id: student, lesson_id: null, instrument_id: 5, start_time: start, room_id: 3,
  attendance: 'present', notes: '', substitute_id: null, teacher_paid: null, pair: false, ...extra,
});
const teachers = new Map([1, 2, 3].map((id) => [id, { id, first_name: `מורה${id}`, last_name: 'א' } as Teacher]));
const students = new Map([10, 20, 30, 40].map((id) => [id, { id, first_name: `תלמיד${id}`, last_name: 'ב' } as Student]));
const base = {
  lessons: [] as Lesson[], choirs: [] as Choir[], slots: [] as ChoirSlot[], saved: [] as DayLesson[], closures: [], locked: false,
  teachers, students, roomLabel: (id: number | null) => (id ? `חדר ${id}` : ''),
};

describe('teacherSchedules', () => {
  it('each teacher gets only their own lessons, with hours from first start to last end', () => {
    const r = teacherSchedules({ ...base, lessons: [lesson(1, '17:00:00'), lesson(2, '16:15:00'), lesson(3, '18:00:00', { teacher_id: 2 })] }, DATE);
    expect(r.map((t) => [t.teacherId, t.start, t.end, t.studentCount])).toEqual([[1, '16:15', '17:30', 2], [2, '18:00', '18:30', 1]]);
    expect(r[0].items.map((i) => i.students)).toEqual([['תלמיד20 ב'], ['תלמיד10 ב']]);
  });

  it('a saved day replaces the weekly schedule', () => {
    const [t] = teacherSchedules({ ...base, lessons: [lesson(1, '17:00:00')], saved: [saved(20, '16:00:00')] }, DATE);
    expect(t.items.map((i) => [i.start, i.students[0]])).toEqual([['16:00', 'תלמיד20 ב']]);
  });

  it('a substitute gets the lesson; the regular teacher only sees who replaces', () => {
    const r = teacherSchedules({ ...base, saved: [saved(10, '16:00:00', { substitute_id: 2 })] }, DATE);
    expect(r.find((t) => t.teacherId === 2)!.items[0].insteadOf).toBe('מורה1 א');
    const regular = r.find((t) => t.teacherId === 1)!;
    expect(regular.items).toEqual([]);
    expect(regular.replaced[0].by).toBe('מורה2 א');
  });

  it('cancelled lessons do not count in the hours and are listed apart', () => {
    const [t] = teacherSchedules({ ...base, saved: [saved(10, '16:00:00', { attendance: 'excused' }), saved(20, '17:00:00')] }, DATE);
    expect([t.start, t.end, t.studentCount]).toEqual(['17:00', '17:30', 1]);
    expect(t.cancelled).toEqual([{ start: '16:00', student: 'תלמיד10 ב' }]);
  });

  it('a pair is one line, and a choir is one line until its end time', () => {
    const choir = { id: 7, name: 'צעירות', teacher_id: 1, room_id: 3, weekday: 2, start_time: '18:00:00', end_time: '19:00:00' } as Choir;
    const [t] = teacherSchedules({
      ...base, lessons: [lesson(1, '16:00:00', { pair: true }), lesson(2, '16:00:00', { pair: true })], choirs: [choir],
      slots: [{ choir_id: 7, teacher_id: 1, weekday: 2, start_time: '18:00:00', room_id: 3, instrument_id: null, student_ids: [30, 40] }],
    }, DATE);
    expect(t.items.map((i) => [i.choir, i.students.length, i.end])).toEqual([['', 2, '16:30'], ['צעירות', 2, '19:00']]);
    expect(t.end).toBe('19:00');
  });

  it('on a holiday only lessons saved for that day count', () => {
    const lessons = [lesson(1, '17:00:00', { weekday: 0 })];
    expect(teacherSchedules({ ...base, lessons }, '2026-12-20')).toEqual([]);
    const [t] = teacherSchedules({ ...base, lessons, saved: [saved(20, '10:00:00', { lesson_date: '2026-12-20' })] }, '2026-12-20');
    expect(t.items[0].start).toBe('10:00');
  });
});

it('only teachers with more than one student get a mail', () => {
  expect([0, 1, 2].map(enoughStudents)).toEqual([false, false, true]);
});

describe('nextStudyDate', () => {
  const lessons = [lesson(1, '16:00:00', { weekday: 0 }), lesson(2, '16:00:00', { weekday: 1 })];
  it('skips weekend and holidays, and days without lessons', () => {
    expect(nextStudyDate('2026-12-13', lessons, [], [])).toBe('2026-12-14');
    expect(nextStudyDate('2026-12-17', lessons, [], [])).toBe('2026-12-21');
    expect(nextStudyDate('2026-12-17', [], [], [])).toBeNull();
  });
  it('a special day with saved lessons counts', () => {
    expect(nextStudyDate('2026-12-17', lessons, [], ['2026-12-18'])).toBe('2026-12-18');
  });
});

describe('scheduleMail', () => {
  it('has the day, the hours and the students by time, and escapes html', () => {
    const [t] = teacherSchedules({
      ...base, lessons: [lesson(1, '16:00:00')], students: new Map([[10, { id: 10, first_name: '<b>דן', last_name: 'ב' } as Student]]),
    }, DATE);
    const m = scheduleMail(t, 'רות');
    expect(m.subject).toBe('המערכת שלך ליום שלישי 20/10/2026');
    expect(m.text).toContain('שעות העבודה: 16:00-16:30');
    expect(m.text).toContain('16:00-16:30  <b>דן ב');
    expect(m.html).not.toContain('<b>');
  });
});
