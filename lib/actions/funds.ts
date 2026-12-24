'use server';

import { ASSIGNEES } from '../constants';
import { DEADLINE_FUNDS, FUND_DEADLINES_MISSING } from '../fundDeadlines';
import { isMissing } from '../recurring';
import { createClient } from '../supabase/server';
import { adminOnly, backTo, dbMessage, done, fail, num, oneOf, str } from './util';

const FLAGS = ['has_referral', 'hmo_reported'] as const;
type Flag = (typeof FLAGS)[number];

/** הפעלה/כיבוי של "יש הפניה" או "נשלח לקופה" לתלמיד/ה אחד/ת מתוך לוח הקופות */
export async function setFundFlag(fd: FormData) {
  const back = backTo(fd, '/funds');
  const id = num(fd, 'id');
  const flag = str(fd, 'flag') as Flag;
  if (!id || !FLAGS.includes(flag)) fail(back, 'בקשה לא תקינה');
  const db = await createClient();
  const { error } = await db.from('students').update({ [flag]: str(fd, 'value') === '1' }).eq('id', id!);
  if (error) fail(back, dbMessage(error));
  done(back, 'עודכן');
}

/** סימון כל התלמידים שברשימה (אחרי סינון) כנשלחו / לא נשלחו לקופה */
export async function setSentMany(fd: FormData) {
  const back = backTo(fd, '/funds');
  const ids = str(fd, 'ids').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) fail(back, 'אין תלמידים ברשימה');
  const value = str(fd, 'value') === '1';
  const db = await createClient();
  const { error } = await db.from('students').update({ hmo_reported: value }).in('id', ids);
  if (error) fail(back, dbMessage(error));
  done(back, `${ids.length} תלמידים סומנו כ${value ? 'נשלחו' : 'לא נשלחו'} לקופה`);
}

const DEADLINES_HOME = '/funds/deadlines';

/** שמירת מועדי ההגשה של כל הקופות (טופס אחד). יום ריק = אין תזכורת לקופה */
export async function saveFundDeadlines(fd: FormData) {
  await adminOnly(DEADLINES_HOME);
  const db = await createClient();
  for (const fund of DEADLINE_FUNDS) {
    const day = num(fd, `${fund}_day`);
    const remind = num(fd, `${fund}_remind`) ?? 7;
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) fail(DEADLINES_HOME, 'היום בחודש צריך להיות בין 1 ל-31');
    if (!Number.isInteger(remind) || remind < 0 || remind > 28) fail(DEADLINES_HOME, 'מספר הימים לתזכורת צריך להיות בין 0 ל-28');
    const assignee = oneOf(str(fd, `${fund}_assignee`), ASSIGNEES) ?? 'management';
    // השורות של הקופות נוצרות במיגרציה, כאן רק מעדכנים
    const { error } = await db.from('fund_deadlines').update({
      deadline_day: day, remind_days: remind, assignee, notes: str(fd, `${fund}_notes`), updated_at: new Date().toISOString(),
    }).eq('fund', fund);
    if (error) fail(DEADLINES_HOME, isMissing(error) ? FUND_DEADLINES_MISSING : dbMessage(error));
  }
  done(DEADLINES_HOME, 'מועדי ההגשה נשמרו');
}
