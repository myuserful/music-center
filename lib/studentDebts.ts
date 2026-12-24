/** מה כל תלמיד/ה חייב/ת: כסף והתחייבויות. לסינון במסך התלמידים ובייצוא לאקסל */
import { account } from './billing';
import type { Charge, FundCommitment, Payment } from './types';

export type StudentDebt = {
  /** חוב על שיעורים (כולל פיקדון שלא שולם) */
  money: number;
  /** זיכוי מכבי שעבר הזמן ולא שולם */
  maccabi: number;
  /** שיעורים שחסרה עליהם התחייבות (לאומית וכללית) */
  commitments: number;
  /** פיקדונות שעוד לא הביאו עליהם התחייבות */
  deposits: number;
};

export type DebtFilter = 'any' | 'money' | 'commitments' | 'maccabi' | 'deposits';
export const DEBT_FILTER_LABELS: Record<DebtFilter, string> = {
  any: 'כל מי שחייב/ת (כסף או התחייבות)',
  money: 'חייבים כסף',
  commitments: 'חסרות התחייבויות',
  maccabi: 'זיכוי מכבי באיחור',
  deposits: 'פיקדון שמחכה להתחייבות',
};
export const isDebtFilter = (v: string): v is DebtFilter => Object.hasOwn(DEBT_FILTER_LABELS, v);

export function studentDebts(b: { charges: Charge[]; payments: Payment[]; commitments: FundCommitment[] }, today: string): Map<number, StudentDebt> {
  const group = <T extends { student_id: number }>(rows: T[]) => {
    const g = new Map<number, T[]>();
    for (const r of rows) {
      const list = g.get(r.student_id);
      if (list) list.push(r); else g.set(r.student_id, [r]);
    }
    return g;
  };
  const charges = group(b.charges);
  const payments = group(b.payments);
  const commitments = group(b.commitments);
  return new Map([...new Set([...charges.keys(), ...payments.keys()])].map((id) => {
    const a = account(charges.get(id) ?? [], payments.get(id) ?? [], today, commitments.get(id) ?? []);
    return [id, { money: Math.max(0, -a.balance), maccabi: a.overdueAmount, commitments: a.commitments.length, deposits: a.deposits.length }];
  }));
}

/** "חייבים כסף" כולל גם זיכוי מכבי באיחור. פיקדון ששולם ומחכה להתחייבות הוא לא חוב, ולכן לא נכלל ב"כל מי שחייב" */
export function matchesDebt(d: StudentDebt | undefined, f: DebtFilter): boolean {
  if (!d) return false;
  const money = d.money + d.maccabi > 0;
  switch (f) {
    case 'any': return money || d.commitments > 0;
    case 'money': return money;
    default: return d[f] > 0;
  }
}
