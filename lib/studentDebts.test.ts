import { describe, expect, it } from 'vitest';
import type { All } from './data';
import { filterStudents, studentFilters } from './filters';
import { matchesDebt, studentDebts } from './studentDebts';
import type { Charge, FundCommitment, Payment } from './types';

const charge = (id: number, student_id: number, over: Partial<Charge>): Charge => ({
  id, student_id, teacher_id: 1, lesson_date: '2026-10-05', kind: 'lesson', track: 'private', description: '',
  amount: 75, due_date: '2026-10-05', commitment_on: null, commitment_ref: '', ...over,
});
const debts = studentDebts({
  charges: [
    charge(1, 1, {}),
    charge(2, 2, { kind: 'commitment', track: 'fund_commitment', amount: 0 }),
    charge(3, 2, { kind: 'commitment', track: 'fund_commitment', amount: 0, lesson_date: '2026-10-12' }),
    charge(4, 3, { kind: 'maccabi_later', track: 'maccabi_split', amount: 95 }),
    charge(5, 4, { kind: 'deposit', track: 'fund_deposit' }),
    charge(6, 5, {}),
  ],
  payments: [4, 5].map((student_id, i) => ({
    id: i + 1, student_id, amount: 75, paid_on: '2026-10-05', method: 'cash', refund: false, maccabi_amount: 0, check_status: null,
  })) as unknown as Payment[],
  commitments: [{ id: 1, student_id: 2, count: 1, received_on: '2026-10-06', transferred: 0 }] as FundCommitment[],
}, '2026-10-20');

const student = (id: number, over = {}) => ({
  id, first_name: 'א', last_name: String(id), id_number: '', status: 'active', health_fund: 'maccabi', health_plan: '', ...over,
});
const all = {
  contacts: [],
  students: [student(1, { status: 'inactive' }), student(2, { health_fund: 'leumit', health_plan: 'לאומית זהב' }),
    student(3, { health_plan: 'מכבי זהב' }), student(4), student(5), student(6, { health_fund: null })],
} as unknown as All;
const ids = (sp: Record<string, string>, d?: typeof debts) => filterStudents(all, studentFilters(sp), d).map((s) => s.id);

describe('סינון תלמידים לפי חובות', () => {
  it('מחשב כסף, זיכוי מכבי, התחייבויות ופיקדונות לכל תלמיד/ה', () => {
    expect(debts.get(1)).toEqual({ money: 75, maccabi: 0, commitments: 0, deposits: 0 });
    expect(debts.get(2)).toEqual({ money: 0, maccabi: 0, commitments: 1, deposits: 0 });
    expect(debts.get(3)).toEqual({ money: 0, maccabi: 95, commitments: 0, deposits: 0 });
    expect(debts.get(4)).toEqual({ money: 0, maccabi: 0, commitments: 0, deposits: 1 });
    expect(matchesDebt(debts.get(5), 'any')).toBe(false);
  });
  it('כל סינון מחזיר את מי שצריך, כולל לא פעילים שחייבים', () => {
    expect(ids({ debt: 'any' }, debts)).toEqual([1, 2, 3]);
    expect(ids({ debt: 'money' }, debts)).toEqual([1, 3]);
    expect(ids({ debt: 'commitments' }, debts)).toEqual([2]);
    expect(ids({ debt: 'maccabi' }, debts)).toEqual([3]);
    expect(ids({ debt: 'deposits' }, debts)).toEqual([4]);
    expect(ids({ debt: 'money', status: 'active' }, debts)).toEqual([3]);
  });
  it('בלי נתוני תשלומים (אין הרשאה) או ערך לא מוכר: הסינון לא פועל', () => {
    expect(ids({ debt: 'money' })).toEqual([2, 3, 4, 5, 6]);
    expect(ids({ debt: 'xyz' }, debts)).toEqual([2, 3, 4, 5, 6]);
  });
  it('סוג מנוי בקופה, ומי שלא הוגדר לו סוג', () => {
    expect(ids({ plan: 'maccabi|מכבי זהב' })).toEqual([3]);
    expect(ids({ plan: 'none' })).toEqual([4, 5]);
    expect(ids({ plan: 'none', fund: 'leumit' })).toEqual([]);
  });
});
