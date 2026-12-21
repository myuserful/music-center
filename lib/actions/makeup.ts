'use server';

import { revalidatePath } from 'next/cache';
import { dayLabel, israelToday, parseRows, validDate } from '../day';
import { isLocked } from '../dayLock';
import { createClient } from '../supabase/server';
import { backTo, dbMessage, done, fail, num, str } from './util';

const MISSING = 'כדי לסמן שיעורים להשלמה צריך להריץ את 0073_makeup_requests.sql ב-Supabase';
const missingTable = (code?: string) => code === '42P01' || code === 'PGRST205';


/**
 * תלמיד/ה רוצה להשלים שיעור אצל מורה. מסגירת יום (makeup_student + rows): קודם נשמר מה שבמסך, כדי ששינויים לא ילכו לאיבוד.
 * מהכרטיס של התלמיד/ה: student_id, teacher_id, missed_date
 */
export async function requestMakeup(fd: FormData) {
  const fromDay = !!str(fd, 'makeup_student');
  const studentId = num(fd, fromDay ? 'makeup_student' : 'student_id');
  const teacherId = num(fd, 'teacher_id');
  const date = str(fd, fromDay ? 'date' : 'missed_date');
  const to = fromDay ? `/daily?date=${date}#t${teacherId}` : backTo(fd, `/students/${studentId}`);
  if (!studentId || !teacherId) fail(to, 'יש לבחור תלמיד/ה ומורה');
  if (date && !validDate(date)) fail(to, 'תאריך לא תקין');

  const db = await createClient();
  if (fromDay && str(fd, 'rows')) {
    const rows = parseRows(str(fd, 'rows'), teacherId!);
    if (!rows) fail(to, 'השורות לא תקינות');
    if (!(await isLocked(db, date))) {
      const { error } = await db.rpc('save_day', { p_teacher: teacherId, p_date: date, p_rows: rows, p_close: false });
      if (error) fail(to, dbMessage(error));
    }
  }
  const same = db.from('makeup_requests').select('id').eq('student_id', studentId!).eq('teacher_id', teacherId!).is('done_date', null);
  const { data: open, error: e1 } = await (date ? same.eq('missed_date', date) : same.is('missed_date', null));
  if (missingTable(e1?.code)) fail(to, MISSING);
  if (e1) fail(to, dbMessage(e1));
  if (open!.length) fail(to, 'כבר מסומן/ת להשלמה על השיעור הזה');
  const { error } = await db.from('makeup_requests').insert({
    student_id: studentId, teacher_id: teacherId, missed_date: date || null, notes: str(fd, 'notes'),
  });
  if (error) fail(to, missingTable(error.code) ? MISSING : dbMessage(error));
  revalidatePath(`/students/${studentId}`);
  done(to, `סומן להשלמה${date ? ` (השיעור של ${dayLabel(date)})` : ''}. כשיתפנה מקום אצל המורה, השם יקפוץ בסגירת יום`);
}

/** ביטול בקשה (כבר לא רוצים להשלים), או סימון ידני שהושלם / שעוד לא */
export async function updateMakeup(fd: FormData) {
  const id = num(fd, 'id');
  const to = backTo(fd, '/daily');
  if (!id) fail(to, 'בקשה לא תקינה');
  const db = await createClient();
  const op = str(fd, 'op');
  const { error } = op === 'delete'
    ? await db.from('makeup_requests').delete().eq('id', id!)
    : await db.from('makeup_requests').update({ done_date: op === 'done' ? israelToday() : null }).eq('id', id!);
  if (error) fail(to, missingTable(error.code) ? MISSING : dbMessage(error));
  done(to, op === 'delete' ? 'הבקשה להשלמה בוטלה' : op === 'done' ? 'סומן שהשיעור הושלם' : 'חזר/ה לרשימת הממתינים להשלמה');
}
