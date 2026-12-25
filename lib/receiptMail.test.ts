import { describe, expect, it } from 'vitest';
import { certificateMissing, certificateTitle, manualStart, numberedReceipts, numbersFor, originalReceipts, originalsFor, receiptMail, receiptMonths, referralHolder } from './receiptMail';

describe('referralHolder', () => {
  it('רק כששם ות"ז מולאו שניהם', () => {
    expect(referralHolder({ referral_name: ' דנה כהן ', referral_id_number: ' 123456782 ' })).toEqual({ name: 'דנה כהן', idNumber: '123456782' });
    expect(referralHolder({ referral_name: 'דנה כהן', referral_id_number: '' })).toBeNull();
    expect(referralHolder({ referral_name: '', referral_id_number: '123456782' })).toBeNull();
  });

  it('לפני 0056 השדות לא קיימים', () => {
    expect(referralHolder({} as Parameters<typeof referralHolder>[0])).toBeNull();
  });
});

describe('manualStart: החל מתאריך באישור ידני', () => {
  const start = (ref: string | null | undefined, ...certs: string[][]) => manualStart(ref, certs.map((dates) => ({ dates }))).date;
  it('קבלה ראשונה: מתחילת ההפניה', () => expect(start('2026-11-03')).toBe('2026-11-03'));
  it('כבר היו קבלות: מהיום שאחרי הטיפול האחרון, בכל סדר', () => {
    expect(start('2026-11-03', ['2026-12-01', '2026-11-24'], ['2026-11-03', '2026-11-10'])).toBe('2026-12-02');
    expect(start(null, ['2026-12-31'])).toBe('2027-01-01');
  });
  it('הפניה חדשה אחרי הקבלה האחרונה קובעת', () => expect(start('2027-01-10', ['2026-12-01'])).toBe('2027-01-10'));
  it('בלי הפניה ובלי קבלות: תחילת שנת הפעילות', () => {
    expect(start(undefined)).toBe('2026-10-18');
  });
});

describe('receiptMonths', () => {
  it('one month, several in a year, across years', () => {
    expect(receiptMonths(['2026-10-21', '2026-10-28'])).toBe('אוקטובר 2026');
    expect(receiptMonths(['2026-11-04', '2026-09-02', '2026-10-21'])).toBe('ספטמבר, אוקטובר ונובמבר 2026');
    expect(receiptMonths(['2026-12-30', '2027-01-06'])).toBe('דצמבר 2026 וינואר 2027');
    expect(receiptMonths([])).toBe('');
  });
});

describe('receiptMail', () => {
  it('subject with the months, body with count and field', () => {
    const m = receiptMail({ name: 'יוסי שנור', dates: ['2026-10-21', '2026-10-28'], field: 'expression' });
    expect(m.subject).toBe('קבלה עבור מכבי - אוקטובר 2026 - יוסי שנור');
    expect(m.body).toContain('על 2 טיפולים בהבעה ויצירה של יוסי שנור בחודש אוקטובר 2026.');
    expect(receiptMail({ name: 'א', dates: ['2026-09-02', '2026-10-21'], field: 'art' }).body).toContain('בחודשים ספטמבר ואוקטובר 2026');
  });
});

describe('originalReceipts', () => {
  const receipts = [
    { id: 1, payment_id: 10, source: 'sumit', url: 'https://app.sumit.co.il/a', number: '21461', amount: 180, issued_on: '2026-10-20' },
    { id: 2, payment_id: 11, source: 'sumit', url: 'https://app.sumit.co.il/b', number: '21460', amount: 380, issued_on: '2026-10-01' },
    { id: 3, payment_id: 12, source: 'manual', url: '', number: '5', amount: 100, issued_on: '2026-10-02' },
    { id: 4, payment_id: 13, source: 'internal', url: '', number: '7', amount: 100, issued_on: '2026-10-03' },
  ];
  const line = (lesson_date: string, kind: string, ...pay: number[]) => ({ charge: { lesson_date, kind }, paidBy: pay.map((paymentId) => ({ paymentId })) });
  const lines = [line('2026-10-07', 'lesson', 11), line('2026-10-21', 'lesson', 11, 10), line('2026-10-28', 'lesson', 10), line('2026-10-29', 'manual', 10)];

  it('only SUMIT receipts with a file, oldest first, with the lessons their payment covered', () => {
    expect(originalReceipts(receipts, lines)).toEqual([
      { id: 2, number: '21460', amount: 380, issuedOn: '2026-10-01', dates: ['2026-10-07', '2026-10-21'] },
      { id: 1, number: '21461', amount: 180, issuedOn: '2026-10-20', dates: ['2026-10-21', '2026-10-28'] },
    ]);
  });

  it('originalsFor picks the receipts that paid the certificate dates', () => {
    const o = originalReceipts(receipts, lines);
    expect(originalsFor(o, ['2026-10-07'])).toEqual([2]);
    expect(originalsFor(o, ['2026-10-21'])).toEqual([2, 1]);
    expect(originalsFor(o, ['2026-11-04'])).toEqual([]);
  });

  it('מספר הקבלה המוצע: של הקבלות ששילמו את התאריכים, כולל הקלדה ידנית ובלי אישור פנימי', () => {
    const n = numberedReceipts(receipts, [...lines, line('2026-10-21', 'lesson', 12, 13)]);
    expect(numbersFor(n, ['2026-10-07'])).toBe('21460');
    expect(numbersFor(n, ['2026-10-21'])).toBe('5, 21460, 21461');
    expect(numbersFor(n, ['2026-11-04'])).toBe('');
  });

  it('השם של האישור כולל את מספר הקבלה המקורית', () => {
    expect(certificateTitle('יוסי כהן', ' 21460, 21461 ')).toBe('אישור קבלה 21460, 21461 - יוסי כהן');
    expect(certificateTitle('יוסי כהן', '12/34')).toBe('אישור קבלה 1234 - יוסי כהן');
    expect(certificateTitle('יוסי כהן', '')).toBe('אישור קבלה - יוסי כהן');
  });

  it('ת"ז ומספר קבלה הם חובה', () => {
    expect(certificateMissing(' ', '21460')).toContain('תעודת זהות');
    expect(certificateMissing('123456782', ' ')).toContain('מספר הקבלה');
    expect(certificateMissing('123456782', '21460')).toBe('');
  });

  it('mail body mentions the originals', () => {
    expect(receiptMail({ name: 'א', dates: ['2026-10-21'], field: 'art', originals: true }).body).toContain('מצורפות גם הקבלות המקוריות');
  });
});
