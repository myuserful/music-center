/**
 * שעוני ההגשה לקופות במסך הראשי: לכל קופה - כמה כבר הוגש וכמה עוד נשאר, לפי הנתונים שבמערכת.
 * לאומית וכללית: התחייבויות שהועברו לקופה מול מה שעוד צריך להעביר (רק על שיעורים שהתקיימו).
 * מאוחדת: פיקדונות שכבר הביאו עליהם התחייבות מול פיקדונות שעוד מחכים להתחייבות.
 * מכבי: תלמידים שהופקה להם קבלה בחודש מול תלמידים שלמדו בחודש ואין להם קבלה, והחזר צפוי להורים.
 */
import { account } from './billing';
import { LEUMIT_FUND_PRICE } from './constants';
import type { DeadlineFund } from './fundDeadlines';
import type { BillingSettings, Charge, FundCommitment, Payment, Receipt, Student } from './types';

export type ClockStats = {
  done: number; left: number;
  doneLabel: string; leftLabel: string;
  /** סכום צפוי (מהקופה, או החזר להורים במכבי). null = לא ידוע */
  money: number | null; moneyLabel: string;
};

type Input = {
  students: Pick<Student, 'id' | 'health_fund' | 'payment_track' | 'status'>[];
  charges: Charge[]; payments: Payment[]; commitments: FundCommitment[]; receipts: Pick<Receipt, 'student_id' | 'kind' | 'issued_on'>[];
  settings: Pick<BillingSettings, 'price_clalit_fund' | 'price_leumit_fund' | 'price_maccabi_later'>;
  /** כמה הקופה משלמת על התחייבות (fund_rates). חסר = לא ידוע */
  rates: Partial<Record<DeadlineFund, number | null>>;
  /** החודש שמגישים עליו בכל קופה (YYYY-MM-01) */
  months: Record<DeadlineFund, string>;
  today: string;
};

const inMonth = (date: string, month: string) => date.slice(0, 7) === month.slice(0, 7);

export function fundClockStats(x: Input): Record<DeadlineFund, ClockStats> {
  const group = <T extends { student_id: number }>(rows: T[]) => {
    const g = new Map<number, T[]>();
    for (const r of rows) g.set(r.student_id, [...(g.get(r.student_id) ?? []), r]);
    return g;
  };
  const chargesOf = group(x.charges);
  const paymentsOf = group(x.payments);
  const commitmentsOf = group(x.commitments);

  // לאומית (מסלול התחייבות) וכללית: מה שהועבר ומה שעוד צריך להעביר
  const transfers = (track: 'fund_commitment' | 'clalit') => {
    let done = 0;
    let left = 0;
    for (const s of x.students.filter((st) => st.payment_track === track)) {
      const a = account(chargesOf.get(s.id) ?? [], paymentsOf.get(s.id) ?? [], x.today, commitmentsOf.get(s.id) ?? []);
      done += a.commitmentsTransferred;
      left += a.commitmentsToTransfer;
    }
    return { done, left };
  };
  const money = (n: number, rate: number | null | undefined) => (rate ? n * Number(rate) : null);

  const leumit = transfers('fund_commitment');
  const clalit = transfers('clalit');

  // מאוחדת: פיקדונות על שיעורים שהתקיימו - עם התחייבות, ובלי
  const meuhedetIds = new Set(x.students.filter((s) => s.health_fund === 'meuhedet').map((s) => s.id));
  const deposits = x.charges.filter((c) => c.kind === 'deposit' && meuhedetIds.has(c.student_id) && c.lesson_date <= x.today);
  const meuhedet = { done: deposits.filter((c) => c.commitment_on).length, left: deposits.filter((c) => !c.commitment_on).length };

  // מכבי: מי שלמד/ה בחודש, והאם הופקה לו/ה קבלה בחודש (את הקבלות ההורים מגישים למכבי)
  const month = x.months.maccabi;
  const maccabiIds = new Set(x.students.filter((s) => s.health_fund === 'maccabi').map((s) => s.id));
  const monthCharges = x.charges.filter((c) => maccabiIds.has(c.student_id) && inMonth(c.lesson_date, month) && c.lesson_date <= x.today);
  const learned = new Set(monthCharges.filter((c) => c.kind === 'lesson' || c.kind === 'maccabi_later').map((c) => c.student_id));
  const withReceipt = new Set(x.receipts.filter((r) => r.kind !== 'deposit' && inMonth(r.issued_on, month) && learned.has(r.student_id)).map((r) => r.student_id));
  const refund = monthCharges.filter((c) => c.kind === 'maccabi_later').reduce((n, c) => n + Number(c.amount), 0);

  return {
    leumit: { ...leumit, doneLabel: 'הועברו', leftLabel: 'להעביר', money: money(leumit.left, x.settings.price_leumit_fund ?? LEUMIT_FUND_PRICE), moneyLabel: 'צפוי מהקופה' },
    clalit: { ...clalit, doneLabel: 'הועברו', leftLabel: 'להעביר', money: money(clalit.left, x.settings.price_clalit_fund), moneyLabel: 'צפוי מהקופה' },
    meuhedet: { ...meuhedet, doneLabel: 'עם התחייבות', leftLabel: 'מחכים להתחייבות', money: money(meuhedet.left, x.rates.meuhedet), moneyLabel: 'פיקדונות פתוחים' },
    maccabi: { done: withReceipt.size, left: learned.size - withReceipt.size, doneLabel: 'קיבלו קבלה', leftLabel: 'בלי קבלה', money: refund || null, moneyLabel: 'החזר צפוי להורים' },
  };
}

/** סוף יום המועד (23:59:59) בשעון ישראל, כ-ISO עם אזור הזמן הנכון (חורף +02, קיץ +03) */
export function israelEndOfDay(date: string): string {
  const probe = new Date(`${date}T12:00:00Z`);
  const tz = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', timeZoneName: 'longOffset' })
    .formatToParts(probe).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+02:00';
  const offset = tz.replace('GMT', '') || '+00:00';
  return `${date}T23:59:59${offset}`;
}

/** כמה דחוף: רגוע, מתקרב (עד 5 ימים), דחוף (עד יומיים או באיחור) */
export type ClockLevel = 'calm' | 'near' | 'hot';
export const clockLevel = (days: number): ClockLevel => (days <= 2 ? 'hot' : days <= 5 ? 'near' : 'calm');
