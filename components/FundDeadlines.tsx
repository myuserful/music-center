import Link from 'next/link';
import { FundClock } from '@/components/FundClock';
import { addMonths, monthLabel, shekel } from '@/lib/billing';
import { HEALTH_FUND_LABELS } from '@/lib/constants';
import { loadBilling, loadReceipts } from '@/lib/data';
import { fundClockStats, israelEndOfDay } from '@/lib/fundClocks';
import { DEADLINE_FUNDS, loadDeadlineRows, type DeadlineFund } from '@/lib/fundDeadlines';
import type { DB } from '@/lib/supabase/server';

/** הצבע של כל קופה בשעונים */
export const FUND_COLORS: Record<DeadlineFund, string> = {
  maccabi: '#1f6fd1', clalit: '#23995a', leumit: '#7b4bc4', meuhedet: '#ef7d1a',
};

const short = (d: string) => { const [, m, day] = d.split('-'); return `${day}/${m}`; };

/** ארבעה שעונים במסך הראשי: ספירה לאחור עד המועד האחרון להגשה בכל קופה, וכמה הוגש וכמה נשאר */
/** showMoney: הסכומים רק למי שיש לו הרשאה למסך התשלומים (המזכירה רואה רק כמה הוגש וכמה נשאר) */
export async function FundClocks({ db, today, showMoney }: { db: DB; today: string; showMoney: boolean }) {
  const [{ rows }, billing, { receipts }, rates] = await Promise.all([
    loadDeadlineRows(db, today), loadBilling(db), loadReceipts(db), db.from('fund_rates').select('fund, amount'),
  ]);
  // לפני 0074 אין שורות: השעונים מוצגים בלי מועד (רק כמה הוגש וכמה נשאר)
  const students = (await db.from('students').select('id, health_fund, payment_track, status')).data ?? [];

  const rowOf = (f: DeadlineFund) => rows.find((r) => r.fund === f);
  const prevMonth = addMonths(`${today.slice(0, 7)}-01`, -1);
  const months = Object.fromEntries(DEADLINE_FUNDS.map((f) => [f, rowOf(f)?.month ?? prevMonth])) as Record<DeadlineFund, string>;
  const stats = fundClockStats({
    students, charges: billing.charges, payments: billing.payments, commitments: billing.commitments, receipts,
    settings: billing.settings, months, today,
    rates: Object.fromEntries(((rates.data ?? []) as { fund: DeadlineFund; amount: number | null }[]).map((r) => [r.fund, r.amount])),
  });

  // הסדר: מכבי, כללית, לאומית, מאוחדת
  const order: DeadlineFund[] = ['maccabi', 'clalit', 'leumit', 'meuhedet'];
  return (
    <section className="fund-clocks" aria-label="מועדי הגשה לקופות">
      <div className="fund-clocks-head">
        <h2>⏱ מועדי הגשה לקופות</h2>
        <Link href="/funds/deadlines" className="btn btn-xs">הגדרת מועדים</Link>
      </div>
      <div className="fund-clocks-grid">
        {order.map((f) => {
          const row = rowOf(f);
          const s = stats[f];
          return (
            <FundClock key={f} fund={f} name={HEALTH_FUND_LABELS[f]} color={FUND_COLORS[f]}
              href={row?.taskId ? `/tasks/${row.taskId}` : '/funds/deadlines'}
              target={row ? israelEndOfDay(row.deadline) : null}
              deadlineText={row ? short(row.deadline) : ''} monthText={monthLabel(months[f]).split(' ')[0]}
              submitted={!!row?.done}
              done={s.done} left={s.left} doneLabel={s.doneLabel} leftLabel={s.leftLabel}
              moneyText={showMoney && s.money ? `${s.moneyLabel}: ${shekel(s.money)}` : null} />
          );
        })}
      </div>
    </section>
  );
}
