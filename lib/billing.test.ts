import { describe, expect, it } from 'vitest';
import {
  account, addMonths, chargesForLesson, diffCharges, dropWaived, freeChoirLessons, freePairLessons, monthRequest, paymentCoverage, planCharges, planReceipts, planSiblingDiscounts, remainingLessonDates, siblingCounted,
  type NewCharge,
} from './billing';
import type { PaymentTrack } from './constants';
import type { BillingSettings, Charge, DayLesson, Payment } from './types';

const S: BillingSettings = {
  price_private: 75, price_maccabi_full: 140, price_maccabi_upfront: 45, price_maccabi_later: 95,
  price_fund_deposit: 75, maccabi_later_months: 2, price_trial: 55, price_clalit: 45, price_clalit_fund: 90,
};
const row = (student: number, attendance: DayLesson['attendance'] = 'present', date = '2026-10-20'): DayLesson => ({
  id: student, lesson_date: date, teacher_id: 1, student_id: student, lesson_id: null, instrument_id: null,
  start_time: '16:00:00', room_id: null, attendance, notes: '', substitute_id: null, teacher_paid: null, pair: false,
});
let nextId = 1;
const charge = (c: Partial<Charge>): Charge => ({
  id: nextId++, student_id: 1, teacher_id: 1, lesson_date: '2026-10-20', kind: 'lesson', track: 'private',
  description: '', amount: 75, due_date: '2026-10-20', commitment_on: null, commitment_ref: '', ...c,
});
const pay = (amount: number, p: Partial<Payment> = {}): Payment => ({
  id: nextId++, student_id: 1, paid_on: '2026-10-01', amount, method: 'cash', reference: '', check_number: '',
  check_bank: '', check_date: null, check_status: null, notes: '', refund: false, maccabi_amount: 0, ...p,
});

describe('dropWaived', () => {
  it('חיוב שנמחק ביד לא חוזר בחיוב מחדש, והשאר כן נוצרים', () => {
    const waived = [{ teacher_id: 1, lesson_date: '2026-10-20', student_id: 1, kind: 'lesson' }];
    const { charges } = planCharges([row(1), row(2)], () => 'private', S, () => '');
    const kept = dropWaived(charges, waived);
    expect(kept.map((c) => c.student_id)).toEqual([2]);
    expect(diffCharges([], kept).insert.map((c) => c.student_id)).toEqual([2]);
  });

  it('רק אותו סוג חיוב: השלמת מכבי נשארת כשנמחק החלק הראשון', () => {
    const waived = [{ teacher_id: 1, lesson_date: '2026-10-20', student_id: 1, kind: 'lesson' }];
    const { charges } = planCharges([row(1)], () => 'maccabi_split', S, () => '');
    expect(dropWaived(charges, waived).map((c) => c.kind)).toEqual(['maccabi_later']);
  });
});

describe('chargesForLesson', () => {
  it('per track', () => {
    expect(chargesForLesson('private', '2026-10-20', S)).toEqual([{ kind: 'lesson', amount: 75, due_date: '2026-10-20' }]);
    expect(chargesForLesson('maccabi_full', '2026-10-20', S)).toEqual([{ kind: 'lesson', amount: 140, due_date: '2026-10-20' }]);
    expect(chargesForLesson('maccabi_split', '2026-10-20', S)).toEqual([
      { kind: 'lesson', amount: 45, due_date: '2026-10-20' },
      { kind: 'maccabi_later', amount: 95, due_date: '2026-12-20' },
    ]);
    expect(chargesForLesson('fund_deposit', '2026-10-20', S)).toEqual([{ kind: 'deposit', amount: 75, due_date: '2026-10-20' }]);
    expect(chargesForLesson('clalit', '2026-10-20', S)).toEqual([
      { kind: 'lesson', amount: 45, due_date: '2026-10-20' },
      { kind: 'commitment', amount: 0, due_date: '2026-10-20' },
    ]);
    expect(chargesForLesson('trial', '2026-10-20', S)).toEqual([{ kind: 'lesson', amount: 55, due_date: '2026-10-20' }]);
    expect(chargesForLesson('unknown', '2026-10-20', S)).toBeNull();
  });

  it('two months later, end of month', () => {
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-28');
    expect(addMonths('2026-10-20', 2)).toBe('2026-12-20');
  });
});

describe('planCharges', () => {
  const tracks: Record<number, PaymentTrack> = { 1: 'private', 2: 'maccabi_split', 3: 'unknown', 4: 'private' };
  it('bills present and no-show, skips excused, reports unknown track', () => {
    const { charges, unbilled } = planCharges(
      [row(1), row(2, 'absent'), row(3), row(4, 'excused')], (id) => tracks[id], S, () => 'שיעור',
    );
    expect(charges.map((c) => [c.student_id, c.kind, c.amount])).toEqual([[1, 'lesson', 75], [2, 'lesson', 45], [2, 'maccabi_later', 95]]);
    expect(unbilled.map((r) => r.student_id)).toEqual([3]);
  });
});

describe('diffCharges', () => {
  const planned: NewCharge[] = [{
    student_id: 1, teacher_id: 1, lesson_date: '2026-10-20', kind: 'lesson', track: 'private', description: '', amount: 75, due_date: '2026-10-20',
  }];
  it('keeps existing, adds missing, removes stale but not deposits with a commitment or manual charges', () => {
    const keep = charge({ student_id: 1 });
    const stale = charge({ student_id: 2 });
    const covered = charge({ student_id: 3, kind: 'deposit', commitment_on: '2026-10-25' });
    const manual = charge({ student_id: 4, kind: 'manual', teacher_id: null });
    expect(diffCharges([keep, stale, covered, manual], planned)).toEqual({ insert: [], remove: [stale.id] });
    expect(diffCharges([], planned).insert).toHaveLength(1);
  });
  it('exact: a charge from another track or price is replaced (track changed for past lessons)', () => {
    const split = charge({ kind: 'lesson', track: 'maccabi_split', amount: 45 });
    const later = charge({ kind: 'maccabi_later', track: 'maccabi_split', amount: 95, due_date: '2026-12-20' });
    const full: NewCharge[] = [{ ...planned[0], track: 'maccabi_full', amount: 140 }];
    expect(diffCharges([split, later], full)).toEqual({ insert: [], remove: [later.id] });
    expect(diffCharges([split, later], full, true)).toEqual({ insert: full, remove: [split.id, later.id] });
    const same = charge({});
    expect(diffCharges([same], planned, true)).toEqual({ insert: [], remove: [] });
  });
});

describe('account', () => {
  const today = '2026-10-25';
  it('balance: payments minus charges already due', () => {
    const a = account([charge({}), charge({ due_date: '2026-10-21' })], [pay(100)], today);
    expect(a.balance).toBe(-50);
    expect(a.lines.map((l) => l.status)).toEqual(['partial', 'paid']);
  });

  it('maccabi later part: upcoming, then overdue after two months', () => {
    const later = charge({ kind: 'maccabi_later', amount: 95, due_date: '2026-12-20' });
    const now = account([charge({ amount: 45 }), later], [pay(45)], today);
    expect(now).toMatchObject({ balance: 0, upcoming: 95, overdueAmount: 0 });
    const after = account([charge({ amount: 45 }), later], [pay(45)], '2026-12-21');
    expect(after).toMatchObject({ balance: 0, overdueAmount: 95 });
    // שולם בחלק שסומן לזיכוי מכבי
    const paid = account([charge({ amount: 45 }), later], [pay(45), pay(95, { maccabi_amount: 95 })], '2026-12-21');
    expect(paid).toMatchObject({ balance: 0, overdueAmount: 0, upcoming: 0 });
  });

  it('a regular payment never covers the Maccabi part (the 180 credit-card bug)', () => {
    // שילמו 180 באשראי על שיעורים. חיוב: 45 היום, 95 זיכוי מכבי בעוד חודשיים
    const lesson = charge({ amount: 45 });
    const later = charge({ kind: 'maccabi_later', amount: 95, due_date: '2026-12-20' });
    const a = account([lesson, later], [pay(180, { method: 'credit' })], today);
    expect(a.balance).toBe(135);
    expect(a.upcoming).toBe(95);
    expect(a.lines.find((l) => l.charge.id === later.id)?.status).toBe('upcoming');
    expect(a.lines.find((l) => l.charge.id === lesson.id)?.status).toBe('paid');
  });

  it('part of a payment marked for Maccabi covers only Maccabi; extra is Maccabi credit', () => {
    const lesson = charge({ amount: 45 });
    const later = charge({ kind: 'maccabi_later', amount: 95, due_date: '2026-12-20' });
    const a = account([lesson, later], [pay(200, { maccabi_amount: 150 })], today);
    expect(a.balance).toBe(5);
    expect(a.upcoming).toBe(0);
    expect(a.maccabiCredit).toBe(55);
  });

  it('deposit with a commitment goes back to the parents as credit; a refund takes it out', () => {
    const dep = charge({ kind: 'deposit', commitment_on: '2026-10-22' });
    expect(account([dep], [pay(75)], today)).toMatchObject({ balance: 75, deposits: [] });
    expect(account([dep], [pay(75), pay(75, { refund: true })], today).balance).toBe(0);
    expect(account([charge({ kind: 'deposit' })], [], today).deposits).toHaveLength(1);
  });

  it('bounced check does not count, discount adds credit', () => {
    const a = account([charge({}), charge({ kind: 'manual', amount: -25 })], [pay(50), pay(75, { check_status: 'bounced' })], today);
    expect(a.balance).toBe(0);
  });
});

describe('monthRequest', () => {
  it('כללית: 45 ₪ לשיעור, מראש לחודש', () => {
    expect(monthRequest([2], '2026-10', '2026-10-20', 'clalit', S, 0)?.total).toBe(45 * 2);
  });

  it('remaining weekly lessons this month times the upfront price, minus credit', () => {
    // אוקטובר 2026: ימי שלישי מ-20 והלאה = 20, 27
    expect(remainingLessonDates([2], '2026-10', '2026-10-20')).toEqual(['2026-10-20', '2026-10-27']);
    expect(monthRequest([2], '2026-10', '2026-10-20', 'private', S, 0)).toEqual({ lessons: 2, free: 0, discount: 0, price: 75, total: 150 });
    expect(monthRequest([2], '2026-10', '2026-10-20', 'maccabi_split', S, 45)?.total).toBe(45);
    expect(monthRequest([2], '2026-10', '2026-10-20', 'private', S, -100)?.total).toBe(250);
    expect(monthRequest([2], '2026-10', '2026-10-20', 'unknown', S, 0)).toBeNull();
  });

  it('a lesson already charged today is not asked for again (student 72)', () => {
    // חמישי: 22.10 כבר נסגר וחויב, נשאר 29.10
    expect(remainingLessonDates([4], '2026-10', '2026-10-22', ['2026-10-22'])).toEqual(['2026-10-29']);
    expect(monthRequest([4], '2026-10', '2026-10-22', 'private', S, -75, ['2026-10-22'])).toEqual({ lessons: 1, free: 0, discount: 0, price: 75, total: 150 });
  });

  it('other funds pay a deposit per lesson, not a month ahead', () => {
    expect(monthRequest([4], '2026-10', '2026-10-22', 'fund_deposit', S, -75, ['2026-10-22'])).toBeNull();
  });
});

describe('payments per charge and receipts', () => {
  const today = '2026-12-25';
  it('each charge knows which payment covered it (oldest payment first)', () => {
    const c1 = charge({ amount: 75, due_date: '2026-10-20', lesson_date: '2026-10-20' });
    const c2 = charge({ amount: 75, due_date: '2026-10-27', lesson_date: '2026-10-27' });
    const p1 = pay(100, { paid_on: '2026-10-01' });
    const p2 = pay(50, { paid_on: '2026-10-28' });
    const a = account([c1, c2], [p2, p1], today);
    const byId = new Map(a.lines.map((l) => [l.charge.id, l.paidBy]));
    expect(byId.get(c1.id)).toEqual([{ paymentId: p1.id, amount: 75 }]);
    expect(byId.get(c2.id)).toEqual([{ paymentId: p1.id, amount: 25 }, { paymentId: p2.id, amount: 50 }]);
  });

  it('maccabi: one payment split 45 + 95 gets two receipts', () => {
    const lesson = charge({ amount: 45, lesson_date: '2026-10-20', due_date: '2026-10-20' });
    const later = charge({ kind: 'maccabi_later', amount: 95, lesson_date: '2026-10-20', due_date: '2026-12-20' });
    const p = pay(140, { maccabi_amount: 95 });
    const plan = planReceipts(account([lesson, later], [p], today).lines, p, 'דני כהן');
    expect(plan).toEqual([
      { kind: 'lesson', amount: 45, description: 'שכר לימוד - דני כהן · שיעורים 20.10' },
      { kind: 'maccabi_later', amount: 95, description: 'השלמת תשלום (זיכוי מכבי) - דני כהן · שיעורים 20.10' },
    ]);
  });

  it('money beyond the charges is a prepayment in the lesson receipt', () => {
    const p = pay(300);
    const plan = planReceipts(account([charge({ amount: 75, lesson_date: '2026-10-20' })], [p], today).lines, p, 'דני');
    expect(plan).toEqual([{ kind: 'lesson', amount: 300, description: 'שכר לימוד - דני · שיעורים 20.10 · תשלום מראש' }]);
  });
});

describe('paymentCoverage', () => {
  it('what each payment covered, and what is left as credit', () => {
    const today = '2026-12-25';
    const lesson = charge({ amount: 45, lesson_date: '2026-10-20', due_date: '2026-10-20' });
    const later = charge({ kind: 'maccabi_later', amount: 95, lesson_date: '2026-10-20', due_date: '2026-12-20' });
    const card = pay(180, { paid_on: '2026-10-21' });
    const mac = pay(100, { paid_on: '2026-11-01', maccabi_amount: 100 });
    const { lines } = account([lesson, later], [card, mac], today);
    expect(paymentCoverage(lines, card)).toEqual({ items: [{ charge: lesson, amount: 45 }], unused: 135, unusedMaccabi: 0 });
    expect(paymentCoverage(lines, mac)).toEqual({ items: [{ charge: later, amount: 95 }], unused: 0, unusedMaccabi: 5 });
  });
});

describe('pair lessons: every 4th is free', () => {
  // תלמיד/ה 1 בזוג, שיעור כל שבוע
  const weeks = ['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13', '2026-10-20'];
  const pairRows = (attendance: (i: number) => DayLesson['attendance'] = () => 'present') =>
    weeks.map((d, i): DayLesson => ({ ...row(1, attendance(i), d), id: 100 + i, pair: true }));

  it('counts across months, not per month', () => {
    const free = freePairLessons(pairRows());
    expect([...free]).toEqual([103, 107]); // 22.9 ו-20.10
  });

  it('lessons cancelled in advance do not count, unexcused absence does', () => {
    const free = freePairLessons(pairRows((i) => (i === 1 ? 'excused' : i === 2 ? 'absent' : 'present')));
    // 1.9, (8.9 בוטל), 15.9 לא הגיע/ה בלי הודעה - נספר, 22.9, 29.9 = הרביעי
    expect([...free]).toEqual([104]);
  });

  it('regular lessons are never free', () => {
    expect(freePairLessons(pairRows().map((r) => ({ ...r, pair: false }))).size).toBe(0);
  });

  it('private: 3 × 75 = 225 for 4 lessons, the free one is a 0 charge', () => {
    const rows = pairRows().slice(0, 4);
    const { charges } = planCharges(rows, () => 'private', S, () => 'שיעור', freePairLessons(rows));
    expect(charges.map((c) => c.amount)).toEqual([75, 75, 75, 0]);
    expect(charges[3].description).toContain('חינם');
  });

  it('maccabi: 45 upfront and 95 later on 3 of 4 only', () => {
    const rows = pairRows().slice(0, 4);
    const { charges } = planCharges(rows, () => 'maccabi_split', S, () => 'שיעור', freePairLessons(rows));
    expect(charges.filter((c) => c.kind === 'lesson').map((c) => c.amount)).toEqual([45, 45, 45, 0]);
    expect(charges.filter((c) => c.kind === 'maccabi_later')).toHaveLength(3);
  });

  it('a charged lesson that became free is replaced', () => {
    const rows = pairRows().slice(0, 4);
    const existing = [charge({ lesson_date: '2026-09-22', amount: 75 })];
    const { charges } = planCharges(rows, () => 'private', S, () => 'שיעור', freePairLessons(rows));
    const { insert, remove } = diffCharges(existing, charges.filter((c) => c.lesson_date === '2026-09-22'));
    expect(remove).toEqual([existing[0].id]);
    expect(insert.map((c) => c.amount)).toEqual([0]);
  });

  it('month request skips the free lesson by position in the cycle', () => {
    // נשארו 4 שלישי באוקטובר (6, 13, 20, 27). כבר חויבו 5 שיעורים בזוג: 6=6, 13=7, 20=8 (חינם), 27=9
    expect(monthRequest([], '2026-10', '2026-10-01', 'private', S, 0, [], { weekdays: [2], done: 5 }))
      .toEqual({ lessons: 3, free: 1, discount: 0, price: 75, total: 225 });
  });
});

describe('הנחת אחים', () => {
  const lessons = (n: number, c: Partial<Charge> = {}) => Array.from({ length: n }, (_, i) =>
    charge({ lesson_date: `2026-10-${String(i + 1).padStart(2, '0')}`, due_date: `2026-10-${String(i + 1).padStart(2, '0')}`, ...c }));
  const asCharge = (c: NewCharge) => charge(c);

  it('הנחה אחת על כל שיעור רביעי, בסכום שנרשם ובתאריך של השיעור', () => {
    const plan = planSiblingDiscounts(lessons(9), 25, null);
    expect(plan.map((c) => [c.kind, c.amount, c.lesson_date])).toEqual([
      ['sibling_discount', -25, '2026-10-04'], ['sibling_discount', -25, '2026-10-08'],
    ]);
    expect(planSiblingDiscounts(lessons(4), 40, null)[0].amount).toBe(-40);
  });

  it('סופרים רק מהתאריך שנבחר', () => {
    expect(planSiblingDiscounts(lessons(7), 25, '2026-10-05')).toHaveLength(0);
    expect(planSiblingDiscounts(lessons(8), 25, '2026-10-05').map((c) => c.lesson_date)).toEqual(['2026-10-08']);
  });

  it('לא נספרים: שיעור חינם בזוג, פיקדון, זיכוי מכבי, ניסיון וחיוב ידני', () => {
    const other = [
      charge({ amount: 0, description: 'חינם' }),
      charge({ kind: 'deposit', track: 'fund_deposit' }),
      charge({ kind: 'maccabi_later', track: 'maccabi_split', amount: 95 }),
      charge({ track: 'trial', amount: 55 }),
      charge({ kind: 'manual' }),
    ];
    expect(siblingCounted(other, null)).toHaveLength(0);
    expect(siblingCounted(lessons(3, { track: 'maccabi_split', amount: 45 }), null)).toHaveLength(3);
    expect(siblingCounted(lessons(1, { track: 'maccabi_full', amount: 140 }), null)).toHaveLength(1);
  });

  it('אותה ספירה גם כשהחיובים מגיעים בסדר אחר', () => {
    expect(planSiblingDiscounts(lessons(4).reverse(), 25, null).map((c) => c.lesson_date)).toEqual(['2026-10-04']);
  });

  it('חישוב חוזר לא מכפיל ולא מוחק, וגם שינוי סכום לא נוגע בהנחה שכבר קיימת', () => {
    const base = lessons(8);
    const existing = planSiblingDiscounts(base, 25, null).map(asCharge);
    expect(diffCharges(existing, planSiblingDiscounts(base, 25, null))).toEqual({ insert: [], remove: [] });
    expect(diffCharges(existing, planSiblingDiscounts(base, 40, null))).toEqual({ insert: [], remove: [] });
  });

  it('שיעור שירד מזיז את ההנחה לשיעור הרביעי החדש', () => {
    const base = lessons(5);
    const existing = planSiblingDiscounts(base, 25, null).map(asCharge);
    const { insert, remove } = diffCharges(existing, planSiblingDiscounts(base.filter((c) => c.lesson_date !== '2026-10-02'), 25, null));
    expect(insert.map((c) => c.lesson_date)).toEqual(['2026-10-05']);
    expect(remove).toEqual([existing[0].id]);
  });

  it('הנחה שנמחקה ביד לא חוזרת', () => {
    const plan = planSiblingDiscounts(lessons(4), 25, null);
    const waived = [{ teacher_id: 1, lesson_date: '2026-10-04', student_id: 1, kind: 'sibling_discount' }];
    expect(dropWaived(plan, waived)).toHaveLength(0);
  });

  it('היתרה והחוב בחשבון מחושבים עם ההנחה', () => {
    const base = lessons(4);
    const charges = [...base, ...planSiblingDiscounts(base, 25, null).map(asCharge)];
    const a = account(charges, [pay(275)], '2026-10-20');
    expect(a.balance).toBe(0);
    expect(a.lines.filter((l) => l.status !== 'paid')).toHaveLength(0);
    expect(account(charges, [], '2026-10-20').balance).toBe(-275);
  });

  it('במכבי מפוצל ההנחה לא נוגעת בזיכוי מכבי', () => {
    const base = lessons(4, { track: 'maccabi_split', amount: 45 });
    const later = charge({ kind: 'maccabi_later', track: 'maccabi_split', amount: 95, due_date: '2026-10-10' });
    const a = account([...base, later, ...planSiblingDiscounts(base, 25, null).map(asCharge)], [pay(155)], '2026-10-20');
    expect(a.balance).toBe(0);
    expect(a.overdueAmount).toBe(95);
  });

  it('הסכום לבקשה מראש כולל הנחה שתגיע החודש', () => {
    // שלישי באוקטובר 2026: 20 ו-27. נספרו כבר 3, אז השיעור הבא הוא הרביעי
    const r = monthRequest([2], '2026-10', '2026-10-20', 'private', S, 0, [], undefined, { amount: 25, done: 3 });
    expect(r).toEqual({ lessons: 2, free: 0, discount: 25, price: 75, total: 125 });
    expect(monthRequest([2], '2026-10', '2026-10-20', 'private', S, 0, [], undefined, { amount: 25, done: 0 })?.discount).toBe(0);
  });
});

describe('לאומית: התחייבות על כל שיעור בלי פיקדון', () => {
  it('כל שיעור יוצר שורת התחייבות של 0 ₪, ואין מה לבקש מראש', () => {
    expect(chargesForLesson('fund_commitment', '2026-10-20', S)).toEqual([{ kind: 'commitment', amount: 0, due_date: '2026-10-20' }]);
    expect(monthRequest([2], '2026-11', '2026-11-01', 'fund_commitment', S, 0)).toBeNull();
  });

  it('פיקדון ששולם (והפך להתחייבות) נשאר זכות להחזיר, והשיעור מחכה להתחייבות', () => {
    const c = charge({ kind: 'commitment', track: 'fund_commitment', amount: 0 });
    const a = account([c], [pay(75)], '2026-11-01');
    expect(a.balance).toBe(75);
    expect(a.commitments).toHaveLength(1);
    expect(a.lines[0].status).toBe('no_commitment');
    // אחרי ההחזר וההתחייבות: אין זכות ואין חסר
    const done = account([{ ...c, commitment_on: '2026-11-02' }], [pay(75), pay(75, { refund: true })], '2026-11-03');
    expect(done.balance).toBe(0);
    expect(done.commitments).toHaveLength(0);
    expect(done.lines[0].status).toBe('returned');
  });

  it('מי שלא שילם פיקדון: אין חוב, רק התחייבות חסרה', () => {
    const a = account([charge({ kind: 'commitment', track: 'fund_commitment', amount: 0 })], [], '2026-11-01');
    expect(a.balance).toBe(0);
    expect(a.commitments).toHaveLength(1);
  });

  it('מעבר מפיקדון: פיקדון שכבר הביאו עליו התחייבות נשאר, ולא נוצרת עליו שורת התחייבות נוספת', () => {
    const kept = charge({ kind: 'deposit', track: 'fund_deposit', commitment_on: '2026-10-25' });
    const open = charge({ kind: 'deposit', track: 'fund_deposit', lesson_date: '2026-10-27', due_date: '2026-10-27' });
    const { charges } = planCharges([row(1), row(1, 'present', '2026-10-27')], () => 'fund_commitment', S, () => '');
    const d = diffCharges([kept, open], charges, true);
    expect(d.remove).toEqual([open.id]);
    expect(d.insert.map((c) => [c.kind, c.lesson_date])).toEqual([['commitment', '2026-10-27']]);
  });
});

describe('לאומית: התחייבויות לפי כמות', () => {
  const fc = (count: number) => ({ id: nextId++, student_id: 1, received_on: '2026-11-01', ref: '', count, notes: '' });
  const lesson = (date: string) => charge({ kind: 'commitment', track: 'fund_commitment', amount: 0, lesson_date: date, due_date: date });

  it('6 התחייבויות על 3 שיעורים: כולם מכוסים, ו-3 בעודף', () => {
    const a = account([lesson('2026-10-20'), lesson('2026-10-27'), lesson('2026-11-03')], [], '2026-11-05', [fc(6)]);
    expect(a.commitments).toHaveLength(0);
    expect(a.commitmentsReceived).toBe(6);
    expect(a.commitmentsSurplus).toBe(3);
    expect(a.lines.every((l) => l.status === 'returned')).toBe(true);
  });

  it('פחות התחייבויות משיעורים: מכסות מהשיעור הראשון, השאר חסרים', () => {
    const a = account([lesson('2026-11-03'), lesson('2026-10-20'), lesson('2026-10-27')], [], '2026-11-05', [fc(1), fc(1)]);
    expect(a.commitments.map((c) => c.lesson_date)).toEqual(['2026-11-03']);
    expect(a.commitmentsSurplus).toBe(0);
  });

  it('הביאו 4 בתחילת החודש, התקיים שיעור אחד: צריך להעביר 1, ואחרי שהעברנו - אין מה להעביר', () => {
    const charges = [lesson('2026-11-03')];
    const a = account(charges, [], '2026-11-05', [fc(4)]);
    expect(a.commitmentsReceived).toBe(4);
    expect(a.commitmentsDue).toBe(1);
    expect(a.commitmentsToTransfer).toBe(1);
    const b = account(charges, [], '2026-11-05', [{ ...fc(4), transferred: 1 }]);
    expect(b.commitmentsTransferred).toBe(1);
    expect(b.commitmentsToTransfer).toBe(0);
    expect(b.commitmentsOverTransferred).toBe(0);
  });

  it('צריך להעביר רק שיעורים שיש עליהם התחייבות; העברה מעבר לכך מסומנת', () => {
    const charges = [lesson('2026-10-20'), lesson('2026-10-27'), lesson('2026-11-03')];
    const a = account(charges, [], '2026-11-05', [{ ...fc(2), transferred: 2 }, fc(1)]);
    expect(a.commitmentsDue).toBe(3);
    expect(a.commitmentsToTransfer).toBe(1);
    const few = account(charges, [], '2026-11-05', [{ ...fc(2), transferred: 2 }]);
    expect(few.commitmentsDue).toBe(2);
    expect(few.commitmentsToTransfer).toBe(0);
    const over = account([lesson('2026-11-03')], [], '2026-11-05', [{ ...fc(4), transferred: 3 }]);
    expect(over.commitmentsOverTransferred).toBe(2);
  });

  it('שיעור חדש אחרי שיש עודף מכוסה אוטומטית', () => {
    const a = account([lesson('2026-10-20'), lesson('2026-11-10')], [], '2026-11-10', [fc(2)]);
    expect(a.commitments).toHaveLength(0);
    expect(a.commitmentsSurplus).toBe(0);
  });
});

describe('מקהלה: מחייבים רק מי שהגיעה, וכל מפגש רביעי חינם', () => {
  const choir = (id: number, date: string, attendance: DayLesson['attendance'] = 'present'): DayLesson =>
    ({ ...row(1, attendance, date), id, choir_id: 7 });

  it('מי שלא הגיעה (או שהמורה ביטל/ה) לא מחויבת, מי שהגיעה מחויבת לפי המסלול', () => {
    const rows = [
      { ...row(1), choir_id: 7 }, { ...row(2, 'absent'), choir_id: 7 }, { ...row(3, 'cancelled'), choir_id: 7 },
    ];
    const { charges } = planCharges(rows, () => 'private', S, () => 'מקהלה');
    expect(charges.map((c) => [c.student_id, c.amount])).toEqual([[1, 75]]);
  });

  it('תלמידה בלי מסלול שלא הגיעה לא חוסמת את הסגירה', () => {
    const { unbilled } = planCharges([{ ...row(1, 'absent'), choir_id: 7 }], () => 'unknown', S, () => '');
    expect(unbilled).toEqual([]);
  });

  it('כל מפגש רביעי שהגיעה אליו חינם, מפגש שלא הגיעה אליו לא נספר', () => {
    const rows = [
      choir(1, '2026-10-06'), choir(2, '2026-10-13', 'absent'), choir(3, '2026-10-20'), choir(4, '2026-10-27'),
      choir(5, '2026-11-03'), choir(6, '2026-11-10'),
    ];
    expect([...freeChoirLessons(rows)]).toEqual([5]);
    const { charges } = planCharges(rows, () => 'maccabi_split', S, () => 'מקהלה', freeChoirLessons(rows));
    const free = charges.filter((c) => c.lesson_date === '2026-11-03');
    expect(free.map((c) => [c.kind, c.amount])).toEqual([['lesson', 0]]);
    expect(free[0].description).toContain('רביעי במקהלה');
  });

  it('מקהלה לא נספרת בסבב של שיעור בזוג', () => {
    const rows = [1, 2, 3, 4].map((i) => ({ ...choir(i, `2026-10-0${i}`), pair: true }));
    expect(freePairLessons(rows).size).toBe(0);
  });
});

describe('כללית: מסלול ברירת מחדל', () => {
  it('חברי כללית מקבלים את מסלול כללית, לאומית התחייבות, מאוחדת פיקדון', async () => {
    const { fundTrack } = await import('./constants');
    expect(fundTrack('clalit')).toBe('clalit');
    expect(fundTrack('leumit')).toBe('fund_commitment');
    expect(fundTrack('meuhedet')).toBe('fund_deposit');
  });
});

describe('כללית: חוב של 45 ₪ וגם התחייבות על כל שיעור', () => {
  it('שיעור שעבר: חוב 45 להורים, והתחייבות חסרה עד שמביאים', () => {
    const { charges } = planCharges([row(1)], () => 'clalit', S, () => '');
    const saved = charges.map((c) => charge(c));
    const a = account(saved, [], '2026-10-20');
    expect(a.balance).toBe(-45);
    expect(a.commitments).toHaveLength(1);
    const after = account(saved, [pay(45)], '2026-10-20', [{ id: 1, student_id: 1, received_on: '2026-10-20', ref: '', count: 1, notes: '', transferred: 0, transferred_on: null }]);
    expect([after.balance, after.commitments.length, after.commitmentsToTransfer]).toEqual([0, 0, 1]);
  });
});
