import Link from 'next/link';
import { SendSchedules, type SendRow } from '@/components/SendSchedules';
import { BackLink, Empty, one, PageHead, type SP } from '@/components/ui';
import { isActivityDate, offName } from '@/lib/activityDays';
import { DAYS } from '@/lib/constants';
import { addDays, dayLabel, dmy, israelToday, validDate, weekdayOf } from '@/lib/day';
import { mailConfigured } from '@/lib/mail';
import { loadNextStudyDate, loadScheduleMails } from '@/lib/scheduleMails';
import { createClient } from '@/lib/supabase/server';

/** השליחה למורים רצה מהדף הזה, ויכולה לקחת יותר מהרגיל */
export const maxDuration = 60;

const whyOff = (date: string) => offName(date) || `יום ${DAYS[weekdayOf(date)]}`;

/** שליחת המערכת של יום אחד לכל מורה במייל: תצוגה מקדימה, אישור ותוצאות. ברירת המחדל: יום הלימודים הבא */
export default async function SendSchedulesPage({ searchParams }: { searchParams: SP }) {
  const asked = one((await searchParams).date);
  const today = israelToday();
  const tomorrow = addDays(today, 1);
  const db = await createClient();
  const date = validDate(asked) ? asked : await loadNextStudyDate(db, today);
  if (!date) {
    return (
      <>
        <BackLink href="/daily">סגירת יום</BackLink>
        <PageHead title="שליחת מערכת למורים" />
        <Empty>אין ימי לימודים בחודשיים הקרובים</Empty>
      </>
    );
  }

  const past = date < today;
  const { mails, logMissing } = await loadScheduleMails(db, date);
  const rows: SendRow[] = mails.map(({ schedule: s, name, email, mail, log }) => ({
    id: s.teacherId, name, email, html: mail.html,
    hours: s.start && s.end ? `${s.start}-${s.end}` : '', students: s.studentCount,
    seen: log?.claim ?? '',
    state: !log ? 'new' : log.error ? 'failed' : !log.sent_at ? 'unknown' : log.body === mail.text ? 'sent' : 'changed',
    sentAt: log?.sent_at ? new Date(log.sent_at).toLocaleString('he-IL', {
      timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
    }) : '',
    error: log?.error ?? '',
  }));

  return (
    <>
      <BackLink href={`/daily?date=${date}`}>סגירת יום · {dayLabel(date)}</BackLink>
      <PageHead title="שליחת מערכת למורים" sub={`יום ${DAYS[weekdayOf(date)]} ${dmy(date)} · כל מורה מקבל/ת רק את השיעורים שלו/ה`}>
        <form className="inline" method="get">
          <input key={date} type="date" name="date" defaultValue={date} min={today} aria-label="תאריך" />
          <button className="btn btn-xs">הצגה</button>
        </form>
        {asked && <Link className="btn btn-xs" href="/daily/send">יום הלימודים הבא</Link>}
      </PageHead>

      {!asked && date !== tomorrow && (
        <div className="flash day-send-note" role="status">
          מחר ({dayLabel(tomorrow)}) אין לימודים, ולכן מוצג יום הלימודים הבא: <strong>{dayLabel(date)}</strong>.
        </div>
      )}
      {asked && !isActivityDate(date) && (
        <div className="flash day-send-note" role="status">
          ב{dayLabel(date)} אין פעילות לפי הלוח ({whyOff(date)}). מוצגים רק שיעורים שנשמרו במיוחד ליום הזה.
        </div>
      )}
      {past && <div className="flash flash-error" role="alert">היום הזה כבר עבר, ואי אפשר לשלוח אותו.</div>}
      {!mailConfigured() && (
        <div className="flash flash-error" role="alert">שליחת מיילים לא מוגדרת: חסרים SMTP_USER ו-SMTP_PASS. אפשר לראות את התצוגה המקדימה, אבל לא לשלוח.</div>
      )}
      {logMissing && (
        <div className="flash flash-error" role="alert">
          כדי שהמערכת תזכור למי כבר נשלח ותמנע שליחה כפולה צריך להריץ את <span dir="ltr">0071_schedule_mails.sql</span> ב-Supabase. עד אז אפשר לשלוח, אבל אחרי יציאה מהדף לא יהיה סימון של מה שנשלח.
        </div>
      )}

      {rows.length === 0 ? <Empty>אין שיעורים ב{dayLabel(date)}</Empty>
        : <SendSchedules key={date} date={date} label={dayLabel(date)} rows={rows} canSend={!past && mailConfigured()} />}
    </>
  );
}
