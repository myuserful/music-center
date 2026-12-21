import type { DayRow } from './day';
import type { MakeupRequest } from './types';

/** מי שביטל/ה מראש או שהמורה ביטל/ה: המקום שלו/ה פנוי (מי שפשוט לא הגיע/ה - לא ידוע מראש) */
const FREES: DayRow['attendance'][] = ['excused', 'cancelled'];

/**
 * השעות שהתפנו אצל המורה ביום הזה: מי שביטל/ה, ומי שהיה/תה במערכת הקבועה והוסר/ה מהיום או הועבר/ה ממנו.
 * שעה שמישהו/י אחר/ת כבר תפס/ה (שורה שמגיעה) לא נחשבת פנויה. ממוין לפי שעה
 */
export function freeSlots(scheduled: Pick<DayRow, 'student_id' | 'start_time' | 'choir_id'>[], rows: DayRow[]): string[] {
  const inDay = new Set(rows.map((r) => r.student_id));
  const taken = new Set(rows.filter((r) => !FREES.includes(r.attendance)).map((r) => r.start_time));
  const times = [
    ...rows.filter((r) => !r.choir_id && FREES.includes(r.attendance)).map((r) => r.start_time),
    ...scheduled.filter((r) => !r.choir_id && !inDay.has(r.student_id)).map((r) => r.start_time),
  ].filter((x): x is string => !!x && !taken.has(x));
  return [...new Set(times)].sort();
}

/**
 * שורה שנוספה ליום (התלמיד/ה לא במערכת הקבועה של המורה ביום הזה, לא העברה ולא מקהלה) והתלמיד/ה הגיע/ה: זה שיעור השלמה.
 * (שורה שנוספה יכולה להיות מקושרת לשיעור הקבוע של התלמיד/ה אצל המורה, בשביל החיוב - אז לא בודקים את lesson_id)
 */
const makeupRow = (regular: Set<number>) => (r: DayRow) =>
  !regular.has(r.student_id) && !r.moved_from && !r.choir_id && r.attendance === 'present';

/**
 * אחרי שמירת היום של מורה: אילו בקשות הושלמו (done) ואילו כבר לא (undone, כי השורה הוסרה מהיום).
 * לכל תלמיד/ה שנוסף/ה ליום - הבקשה הוותיקה שלו/ה אצל המורה הזה/ו. requests = הבקשות של המורה,
 * regular = התלמידים שבמערכת הקבועה של המורה ביום הזה
 */
export function makeupChanges(requests: MakeupRequest[], rows: DayRow[], teacherId: number, date: string, regular: Set<number>) {
  const students = new Set(rows.filter(makeupRow(regular)).map((r) => r.student_id));
  const mine = requests.filter((q) => q.teacher_id === teacherId);
  // מה שכבר הושלם ביום הזה ועדיין בשורות - נשאר
  const keep = mine.filter((q) => q.done_date === date && students.has(q.student_id));
  const covered = new Set(keep.map((q) => q.student_id));
  const done: number[] = [];
  for (const q of mine.filter((x) => x.done_date === null && (!x.missed_date || x.missed_date < date))
    .sort((a, b) => (a.missed_date ?? '').localeCompare(b.missed_date ?? '') || a.id - b.id)) {
    if (!students.has(q.student_id) || covered.has(q.student_id)) continue;
    covered.add(q.student_id);
    done.push(q.id);
  }
  const undone = mine.filter((q) => q.done_date === date && !students.has(q.student_id)).map((q) => q.id);
  return { done, undone };
}
