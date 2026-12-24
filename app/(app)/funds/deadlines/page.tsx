import { BackLink, Flash, PageHead, type SP } from '@/components/ui';
import { saveFundDeadlines } from '@/lib/actions/funds';
import { monthLabel } from '@/lib/billing';
import { ASSIGNEE_LABELS, ASSIGNEES, HEALTH_FUND_LABELS } from '@/lib/constants';
import { DEADLINE_FUNDS, FUND_DEADLINE_HINTS, FUND_DEADLINES_MISSING, nextDeadline, remindFrom, type FundDeadline } from '@/lib/fundDeadlines';
import { isMissing } from '@/lib/recurring';
import { getRole } from '@/lib/roles';
import { createClient } from '@/lib/supabase/server';

const short = (d: string) => d.split('-').reverse().join('/');

/** מועדי הגשה לקופות: עד איזה יום מגישים את החודש הקודם, וכמה ימים לפני נוצרת משימה */
export default async function FundDeadlinesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = await createClient();
  const { data, error } = await db.from('fund_deadlines').select('*');
  const missing = isMissing(error);
  const isAdmin = (await getRole()) === 'admin';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const byFund = new Map(((data ?? []) as FundDeadline[]).map((d) => [d.fund, d]));

  return (
    <>
      <BackLink href="/funds">קופות חולים</BackLink>
      <PageHead title="מועדי הגשה לקופות" sub="בכל חודש נוצרת לבד משימה עם דד ליין, כמה ימים לפני המועד האחרון" />
      <Flash sp={sp} />
      {missing && <div className="flash flash-error" role="alert">{FUND_DEADLINES_MISSING}. עד אז אין תזכורות.</div>}
      {error && !missing && <div className="flash flash-error" role="alert">{error.message}</div>}

      <form action={saveFundDeadlines}>
        <div className="grid grid-2">
          {DEADLINE_FUNDS.map((fund) => {
            const d = byFund.get(fund);
            const next = d ? nextDeadline(d, today) : null;
            return (
              <section key={fund} className={`card fund-deadline fund-${fund}`}>
                <h2>{HEALTH_FUND_LABELS[fund]}</h2>
                <p className="muted">{FUND_DEADLINE_HINTS[fund]}</p>
                <div className="form-grid">
                  <label>
                    מגישים עד יום (בחודש שאחרי)
                    <input type="number" name={`${fund}_day`} min="1" max="31" defaultValue={d?.deadline_day ?? ''} placeholder="לא נקבע" disabled={!isAdmin} />
                  </label>
                  <label>
                    כמה ימים לפני להזכיר
                    <input type="number" name={`${fund}_remind`} min="0" max="28" defaultValue={d?.remind_days ?? 7} disabled={!isAdmin} />
                  </label>
                  <label>
                    מי מטפל/ת
                    <select name={`${fund}_assignee`} defaultValue={d?.assignee ?? 'management'} disabled={!isAdmin}>
                      {ASSIGNEES.map((a) => <option key={a} value={a}>{ASSIGNEE_LABELS[a]}</option>)}
                    </select>
                  </label>
                  <label style={{ gridColumn: "1 / -1" }}>
                    הערה למשימה (לא חובה)
                    <input name={`${fund}_notes`} defaultValue={d?.notes ?? ''} placeholder="למשל: שם משתמש, טלפון של מוקד הספקים" disabled={!isAdmin} />
                  </label>
                </div>
                <p className="muted">
                  {next
                    ? <>המועד הקרוב: {monthLabel(next.month)} עד <strong>{short(next.deadline)}</strong> · המשימה נוצרת ב-{short(remindFrom(next.deadline, d!.remind_days))}</>
                    : 'לא נקבע מועד, ולכן אין תזכורת לקופה הזו.'}
                </p>
              </section>
            );
          })}
        </div>
        {isAdmin
          ? <div className="form-foot"><button className="btn btn-primary" disabled={missing}>שמירה</button></div>
          : <p className="muted">רק מנהל יכול לשנות את המועדים.</p>}
      </form>
    </>
  );
}
