'use server';

import { revalidatePath } from 'next/cache';
import { israelToday, validDate } from '../day';
import { mailConfigured, sendMail } from '../mail';
import { can } from '../roles';
import { claimMail, finishMail, loadScheduleMails } from '../scheduleMails';
import { createClient } from '../supabase/server';
import { enoughStudents } from '../teacherSchedule';
import { str } from './util';

export type SendResult = {
  /** שגיאה כללית: לא נשלח כלום */
  error?: string;
  sent: { id: number; name: string; email: string }[];
  failed: { id: number; name: string; reason: string }[];
  /** לא נשלח כי כבר נשלח בינתיים */
  skipped: { id: number; name: string; reason: string }[];
};

/** כמה מיילים נשלחים במקביל */
const PARALLEL = 4;

/** שליחת המערכת של היום למורים שסומנו. התוכן נבנה מחדש מהמסד ברגע השליחה */
export async function sendSchedules(fd: FormData): Promise<SendResult> {
  const result: SendResult = { sent: [], failed: [], skipped: [] };
  if (!(await can('daily'))) return { ...result, error: 'אין לך הרשאה לפעולה הזו' };
  const date = str(fd, 'date');
  if (!validDate(date)) return { ...result, error: 'תאריך לא תקין' };
  if (date < israelToday()) return { ...result, error: 'אי אפשר לשלוח מערכת של יום שעבר' };
  if (!mailConfigured()) return { ...result, error: 'שליחת מיילים לא מוגדרת: חסרים SMTP_USER ו-SMTP_PASS' };
  const ids = [...new Set(fd.getAll('teacher').map(Number))].filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) return { ...result, error: 'לא סומנו מורים' };

  const db = await createClient();
  let mails: Awaited<ReturnType<typeof loadScheduleMails>>['mails'];
  try {
    ({ mails } = await loadScheduleMails(db, date));
  } catch (e) {
    return { ...result, error: `לא נשלח כלום: ${(e as Error).message}` };
  }

  const queue = [...ids];
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const m = mails.find((x) => x.schedule.teacherId === id);
      if (!m) { result.failed.push({ id, name: `מורה ${id}`, reason: 'כבר אין לו/ה שיעורים ביום הזה' }); continue; }
      const who = { id, name: m.name };
      if (!m.email) { result.failed.push({ ...who, reason: 'אין מייל תקין בכרטיס' }); continue; }
      if (!enoughStudents(m.schedule.studentCount)) { result.failed.push({ ...who, reason: 'יש לו/ה פחות משני תלמידים ביום הזה' }); continue; }
      try {
        const claim = await claimMail(db, { teacherId: id, date, email: m.email, body: m.mail.text, seen: str(fd, `seen_${id}`) });
        if (!claim.ok) { (claim.reason === 'taken' ? result.skipped : result.failed).push({ ...who, reason: claim.message }); continue; }
        try {
          await sendMail({ to: m.email, ...m.mail });
        } catch (e) {
          const reason = e instanceof Error ? e.message : 'שליחת המייל נכשלה';
          await finishMail(db, claim.claim, reason);
          result.failed.push({ ...who, reason });
          continue;
        }
        result.sent.push({ ...who, email: m.email });
        await finishMail(db, claim.claim);
      } catch (e) {
        // תקלה במסד: אם המייל כבר יצא הוא נשאר ברשימת מה שנשלח
        console.error('sendSchedules:', e);
        if (!result.sent.some((x) => x.id === id)) result.failed.push({ ...who, reason: 'תקלה בגישה לנתונים' });
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  revalidatePath('/daily/send');
  return result;
}
