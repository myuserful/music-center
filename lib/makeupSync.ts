import 'server-only';
import { makeupChanges } from './makeup';
import { weekdayOf, type DayRow } from './day';
import type { DB } from './supabase/server';
import type { MakeupRequest } from './types';

const missingTable = (code?: string) => code === '42P01' || code === 'PGRST205';

/**
 * אחרי שמירת היום של מורה: מי שנוסף/ה ליום והגיע/ה - השיעור שלו/ה להשלמה מסומן שהושלם (ומי שהוסר/ה - חוזר/ת להמתנה).
 * לפני 0073: לא עושה כלום. מחזיר כמה הושלמו
 */
export async function syncMakeups(db: DB, teacherId: number, date: string, rows: DayRow[]): Promise<number> {
  const [{ data, error }, lessons] = await Promise.all([
    db.from('makeup_requests').select('*').eq('teacher_id', teacherId).or(`done_date.is.null,done_date.eq.${date}`),
    // מי שבמערכת הקבועה של המורה ביום הזה (הם לא שיעור השלמה)
    db.from('lessons').select('student_id').eq('teacher_id', teacherId).eq('weekday', weekdayOf(date)),
  ]);
  if (missingTable(error?.code)) return 0;
  if (error) throw new Error(error.message);
  if (lessons.error) throw new Error(lessons.error.message);
  const regular = new Set((lessons.data ?? []).map((l) => l.student_id as number));
  const { done: ids, undone } = makeupChanges(data as MakeupRequest[], rows, teacherId, date, regular);
  if (ids.length) {
    const { error: e } = await db.from('makeup_requests').update({ done_date: date }).in('id', ids);
    if (e) throw new Error(e.message);
  }
  if (undone.length) {
    const { error: e } = await db.from('makeup_requests').update({ done_date: null }).in('id', undone);
    if (e) throw new Error(e.message);
  }
  return ids.length;
}
