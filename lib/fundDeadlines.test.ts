import { describe, expect, it } from 'vitest';
import { deadlineFor, deadlineTitle, dueReminders, nextDeadline, remindFrom, type FundDeadline } from './fundDeadlines';

const leumit = (over: Partial<FundDeadline> = {}): FundDeadline => ({
  fund: 'leumit', deadline_day: 10, remind_days: 7, assignee: 'management', notes: '', ...over,
});
const months = (r: ReturnType<typeof dueReminders>) => r.map((d) => `${d.month}>${d.deadline}`);

describe('deadlineFor', () => {
  it('is the chosen day of the next month, clamped to short months', () => {
    expect(deadlineFor('2026-11-01', 10)).toBe('2026-12-10');
    expect(deadlineFor('2026-12-01', 10)).toBe('2027-01-10');
    expect(deadlineFor('2027-01-01', 31)).toBe('2027-02-28');
  });
});

describe('remindFrom', () => {
  it('counts back across months', () => {
    expect(remindFrom('2026-12-03', 7)).toBe('2026-11-26');
  });
});

describe('dueReminders', () => {
  it('starts reminding a week before the deadline, for the previous month', () => {
    expect(dueReminders([leumit()], [], '2026-12-02')).toEqual([]);
    expect(months(dueReminders([leumit()], [], '2026-12-03'))).toEqual(['2026-11-01>2026-12-10']);
    expect(months(dueReminders([leumit()], [], '2026-12-10'))).toEqual(['2026-11-01>2026-12-10']);
  });

  it('does not create a task after the deadline passed', () => {
    expect(dueReminders([leumit()], [], '2026-12-11')).toEqual([]);
  });

  it('never repeats a month that already has a task', () => {
    expect(dueReminders([leumit()], [{ fund: 'leumit', month: '2026-11-01' }], '2026-12-05')).toEqual([]);
  });

  it('skips funds without a deadline', () => {
    expect(dueReminders([leumit({ deadline_day: null })], [], '2026-12-05')).toEqual([]);
  });

  it('a deadline on the 1st reminds already at the end of the month itself', () => {
    expect(months(dueReminders([leumit({ deadline_day: 1 })], [], '2026-11-27'))).toEqual(['2026-11-01>2026-12-01']);
  });
});

describe('nextDeadline', () => {
  it('moves to the next month once the deadline passed', () => {
    expect(nextDeadline(leumit(), '2026-12-10')).toEqual({ month: '2026-11-01', deadline: '2026-12-10' });
    expect(nextDeadline(leumit(), '2026-12-11')).toEqual({ month: '2026-12-01', deadline: '2027-01-10' });
  });
});

describe('deadlineTitle', () => {
  it('names the fund and the month, and for Maccabi reminds the parents', () => {
    expect(deadlineTitle('leumit', '2026-11-01')).toContain('ללאומית');
    expect(deadlineTitle('maccabi', '2026-11-01')).toContain('להורים במכבי');
  });
});

describe('fund clocks', async () => {
  const { israelEndOfDay, clockLevel, fundClockStats } = await import('./fundClocks');
  it('ends the deadline day at midnight Israel time, winter and summer', () => {
    expect(israelEndOfDay('2026-12-10')).toBe('2026-12-10T23:59:59+02:00');
    expect(israelEndOfDay('2026-07-10')).toBe('2026-07-10T23:59:59+03:00');
  });
  it('turns hot two days before, near five days before', () => {
    expect([clockLevel(6), clockLevel(5), clockLevel(2), clockLevel(-1)]).toEqual(['calm', 'near', 'hot', 'hot']);
  });
  it('counts Maccabi students who learned in the month with and without a receipt', () => {
    const charge = (student_id: number, kind: string, amount = 0) => ({
      id: student_id * 10 + amount, student_id, teacher_id: 1, lesson_date: '2026-11-05', kind, track: 'maccabi_split',
      description: '', amount, due_date: '2026-11-05', commitment_on: null, commitment_ref: '',
    }) as never;
    const s = fundClockStats({
      students: [{ id: 1, health_fund: 'maccabi', payment_track: 'maccabi_split', status: 'active' },
        { id: 2, health_fund: 'maccabi', payment_track: 'maccabi_split', status: 'active' }],
      charges: [charge(1, 'lesson', 45), charge(1, 'maccabi_later', 95), charge(2, 'lesson', 45)],
      payments: [], commitments: [], receipts: [{ student_id: 1, kind: 'lesson', issued_on: '2026-11-07' }],
      settings: { price_clalit_fund: 90, price_maccabi_later: 95 }, rates: {},
      months: { maccabi: '2026-11-01', clalit: '2026-11-01', leumit: '2026-11-01', meuhedet: '2026-11-01' }, today: '2026-12-01',
    });
    expect(s.maccabi).toMatchObject({ done: 1, left: 1, money: 95 });
  });
});
