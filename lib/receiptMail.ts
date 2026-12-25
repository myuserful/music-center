import { ACTIVITY_YEAR, shortDate } from './activityDays';
import { RECEIPT_FIELD_LABELS, type ReceiptField } from './constants';
import { addDays } from './day';
import type { Student } from './types';

/** השם ות"ז שעל ההפניה, אם מולאו שניהם. לפני 0056 השדות לא קיימים */
export function referralHolder(s: Pick<Student, 'referral_name' | 'referral_id_number'>) {
  const name = s.referral_name?.trim(), idNumber = s.referral_id_number?.trim();
  return name && idNumber ? { name, idNumber } : null;
}

/** קבלה מקורית מ-SUMIT שאפשר לצרף למייל של האישור, והשיעורים שהתשלום שלה כיסה */
export type OriginalReceipt = { id: number; number: string; amount: number; issuedOn: string; dates: string[] };

/** הקבלות המקוריות של התלמיד/ה (רק מ-SUMIT, עם קישור לקובץ), ולכל אחת תאריכי השיעורים שהתשלום שלה שילם */
export function originalReceipts(
  receipts: { id: number; payment_id: number; source: string; url: string; sumit_document_id?: number | null; number: string; amount: number; issued_on: string }[],
  lines: { charge: { lesson_date: string; kind: string }; paidBy: { paymentId: number | null }[] }[],
): OriginalReceipt[] {
  return receipts.filter((r) => r.source === 'sumit' && (r.sumit_document_id || r.url)).map((r) => ({
    id: r.id, number: r.number, amount: Number(r.amount), issuedOn: r.issued_on,
    dates: [...new Set(lines
      .filter((l) => l.charge.kind !== 'manual' && l.paidBy.some((x) => x.paymentId === r.payment_id))
      .map((l) => l.charge.lesson_date))].sort(),
  })).sort((a, b) => a.issuedOn.localeCompare(b.issuedOn) || Number(a.number) - Number(b.number));
}

/** הקבלות המקוריות ששילמו לפחות אחד מהתאריכים שבאישור */
export const originalsFor = (originals: OriginalReceipt[], dates: string[]) =>
  originals.filter((o) => o.dates.some((d) => dates.includes(d))).map((o) => o.id);

type PaidLine = { charge: { lesson_date: string; kind: string }; paidBy: { paymentId: number | null }[] };
/** מספר קבלה מקורית, ותאריכי השיעורים שהתשלום שלה שילם */
export type NumberedReceipt = { number: string; dates: string[] };

/** מספרי הקבלות המקוריות של התלמיד/ה: מ-SUMIT ומה שהוקלד ביד. אישור פנימי הוא לא קבלה, ולא נכלל */
export function numberedReceipts(receipts: { payment_id: number; source: string; number: string }[], lines: PaidLine[]): NumberedReceipt[] {
  return receipts.filter((r) => r.source !== 'internal' && r.number.trim()).map((r) => ({
    number: r.number.trim(),
    dates: lines.filter((l) => l.charge.kind !== 'manual' && l.paidBy.some((x) => x.paymentId === r.payment_id)).map((l) => l.charge.lesson_date),
  }));
}

/** מספרי הקבלות ששילמו את התאריכים שבאישור: "21460, 21465" */
export const numbersFor = (list: NumberedReceipt[], dates: string[]) =>
  [...new Set(list.filter((r) => r.dates.some((d) => dates.includes(d))).map((r) => r.number))]
    .sort((a, b) => Number(a) - Number(b)).join(', ');

/** שם אישור הקבלה (הקובץ והכותרת שלו), עם מספר הקבלה המקורית: "אישור קבלה 21460 - יוסי כהן" */
export const certificateTitle = (name: string, number: string) =>
  `אישור קבלה${number.trim() ? ` ${number.trim()}` : ''} - ${name}`.replace(/[\/\\:*?"<>|]/g, '');

/**
 * מאיזה תאריך מתחיל אישור קבלה ידני, ולמה: היום שאחרי הטיפול האחרון שכבר היה באישור (כדי שלא יופיע פעמיים),
 * ואם עוד לא היה אישור - תחילת ההפניה. הפניה חדשה שמתחילה אחרי האישור האחרון קובעת. בלי שניהם: תחילת שנת הפעילות
 */
export function manualStart(referralFrom: string | null | undefined, certificates: { dates: string[] }[]): { date: string; reason: string } {
  const last = certificates.flatMap((c) => c.dates).sort().at(-1);
  const next = last ? addDays(last, 1) : '';
  if (referralFrom && referralFrom >= next) return { date: referralFrom, reason: 'תחילת ההפניה' };
  if (last) return { date: next, reason: `אחרי הטיפול האחרון שכבר היה בקבלה (${shortDate(last)})` };
  return { date: ACTIVITY_YEAR.start, reason: 'תחילת שנת הפעילות. לא מולא בכרטיס תאריך תחילת הפניה' };
}

/** מה חסר כדי להפיק אישור קבלה: ת"ז ומספר הקבלה המקורית הם חובה. ריק = הכול מלא */
export function certificateMissing(idNumber: string, number: string): string {
  if (!idNumber.trim()) return 'אי אפשר להפיק אישור קבלה בלי תעודת זהות: צריך למלא ת"ז בכרטיס התלמיד/ה ולשמור';
  if (!number.trim()) return 'חסר מספר הקבלה המקורית';
  return '';
}

/** סך כל הקבצים שמעלים לצירוף (מגבלת גודל הבקשה בשרת) */
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

const MONTHS =['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** "א, ב וג" */
const andList = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ו${items.at(-1)}`);

/**
 * החודשים של תאריכי הקבלה: "אוקטובר 2026", "ספטמבר ואוקטובר 2026", "דצמבר 2026 וינואר 2027".
 * באותה שנה - השנה פעם אחת בסוף
 */
export function receiptMonths(dates: string[]): string {
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].sort();
  if (!months.length) return '';
  const name = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];
  const years = new Set(months.map((m) => m.slice(0, 4)));
  if (years.size === 1) return `${andList(months.map(name))} ${months[0].slice(0, 4)}`;
  return andList(months.map((m) => `${name(m)} ${m.slice(0, 4)}`));
}

/** הנושא והגוף המוצעים למייל עם אישור הקבלה למכבי (אפשר לערוך לפני השליחה) */
export function receiptMail({ name, dates, field, originals = false }: {
  name: string; dates: string[]; field: ReceiptField;
  /** מצורפות גם הקבלות המקוריות */
  originals?: boolean;
}) {
  const months = receiptMonths(dates);
  const plural = new Set(dates.map((d) => d.slice(0, 7))).size > 1;
  return {
    subject: `קבלה עבור מכבי${months ? ` - ${months}` : ''} - ${name}`,
    body: [
      'שלום רב,',
      '',
      `מצורפת קבלה עבור מכבי על ${dates.length} טיפולים ב${RECEIPT_FIELD_LABELS[field]} של ${name}${months ? ` ${plural ? 'בחודשים' : 'בחודש'} ${months}` : ''}.`,
      originals ? 'מצורפות גם הקבלות המקוריות. אפשר להגיש את הכול למכבי לקבלת ההחזר.' : 'אפשר להגיש אותה למכבי לקבלת ההחזר.',
      '',
      'לכל שאלה אנחנו כאן.',
      '',
      'בברכה,',
      'מקצב',
    ].join('\n'),
  };
}
