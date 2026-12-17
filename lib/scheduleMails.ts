import 'server-only';
import { randomUUID } from 'node:crypto';
import { addDays, choirSlots } from './day';
import { loadAll, loadDay } from './data';
import { validEmail } from './mail';
import type { DB } from './supabase/server';
import { nextStudyDate, scheduleMail, teacherSchedules } from './teacherSchedule';
import { fullName } from './types';

/** שליחת המערכת למורה ליום אחד (0071). sent_at ריק ובלי error = השליחה התחילה ולא ידוע אם הסתיימה */
export type ScheduleMailLog = {
  teacher_id: number; lesson_date: string; claim: string; email: string; body: string; sent_at: string | null; error: string;
};
const MISSING = ['42P01', 'PGRST205'];

/** יום הלימודים הבא, לפי מערכת השעות, הלוח ומה שנשמר במיוחד לימים הקרובים */
export async function loadNextStudyDate(db: DB, today: string): Promise<string | null> {
  const [all, saved] = await Promise.all([
    loadAll(db),
    db.from('day_lessons').select('lesson_date').gt('lesson_date', today).lte('lesson_date', addDays(today, 60))
      .eq('attendance', 'present').order('lesson_date'),
  ]);
  if (saved.error && !MISSING.includes(saved.error.code)) throw new Error(saved.error.message);
  return nextStudyDate(today, all.lessons, choirSlots(all), (saved.data ?? []).map((r) => r.lesson_date as string));
}

/** המערכות של כל המורים ליום, עם המייל המוכן, הכתובת ומה כבר נשלח */
export async function loadScheduleMails(db: DB, date: string) {
  const [all, day, log] = await Promise.all([
    loadAll(db), loadDay(db, date), db.from('schedule_mails').select('*').eq('lesson_date', date),
  ]);
  if (log.error && !MISSING.includes(log.error.code)) throw new Error(log.error.message);
  const logs = new Map(((log.data ?? []) as ScheduleMailLog[]).map((l) => [l.teacher_id, l]));
  const { maps } = all;
  const mails = teacherSchedules({
    lessons: all.lessons, choirs: all.choirs, slots: day.missingChoir ? [] : choirSlots(all), saved: day.lessons, closures: day.closures,
    locked: !!day.lock && !day.lock.unlocked_at, teachers: maps.teacher, students: maps.student, roomLabel: all.roomLabel,
  }, date).map((schedule) => {
    const t = maps.teacher.get(schedule.teacherId)!;
    return {
      schedule, name: fullName(t), email: validEmail(t.email) ? t.email.trim() : '',
      mail: scheduleMail(schedule, t.first_name.trim() || fullName(t)), log: logs.get(t.id) ?? null,
    };
  });
  return { mails, logMissing: !!log.error };
}

export type Claim = { ok: true; claim: string | null } | { ok: false; reason: 'taken' | 'error'; message: string };

/**
 * תופסים את השליחה לפני ששולחים, כדי שלחיצה כפולה (או שני אנשים במקביל) לא תשלח פעמיים:
 * seen = מה שהיה רשום כשהמסך נטען. אם מאז מישהו כבר התחיל לשלוח - לא שולחים שוב. לפני 0071 אין רישום (claim ריק)
 */
export async function claimMail(db: DB, m: { teacherId: number; date: string; email: string; body: string; seen: string }): Promise<Claim> {
  const claim = randomUUID();
  const row = { claim, email: m.email, body: m.body, sent_at: null, error: '', claimed_at: new Date().toISOString() };
  const taken: Claim = { ok: false, reason: 'taken', message: 'כבר נשלח, או נשלח ברגע זה ממקום אחר' };
  if (m.seen) {
    const { data, error } = await db.from('schedule_mails').update(row)
      .eq('teacher_id', m.teacherId).eq('lesson_date', m.date).eq('claim', m.seen).select('teacher_id');
    if (error) return { ok: false, reason: 'error', message: error.message };
    return data.length ? { ok: true, claim } : taken;
  }
  const { error } = await db.from('schedule_mails').insert({ teacher_id: m.teacherId, lesson_date: m.date, ...row });
  if (!error) return { ok: true, claim };
  if (MISSING.includes(error.code)) return { ok: true, claim: null };
  return error.code === '23505' ? taken : { ok: false, reason: 'error', message: error.message };
}

/** רישום התוצאה. אם הרישום נכשל השורה נשארת "לא ידוע", ולא נשלחת שוב בלי סימון */
export async function finishMail(db: DB, claim: string | null, error = ''): Promise<void> {
  if (!claim) return;
  const r = await db.from('schedule_mails').update(error ? { error } : { sent_at: new Date().toISOString() }).eq('claim', claim);
  if (r.error) console.error('schedule_mails:', r.error.message);
}
