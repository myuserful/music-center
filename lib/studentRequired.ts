/** שדות החובה בשמירת תלמיד/ה. אותה בדיקה בדפדפן (מסמן מה חסר, בלי למחוק) ובשרת */

/** טלפון ישראלי תקין (נייד, 07x או קווי, גם עם 972), או מספר מחו"ל שמתחיל ב-+ או 00 */
export function validPhone(phone: string): boolean {
  const p = phone.trim();
  const digits = p.replace(/\D/g, '');
  const local = digits.replace(/^(00)?972/, '0').replace(/^00(?=[2-9])/, '0');
  if (/^0([57]\d{8}|[23489]\d{7})$/.test(local)) return true;
  return /^(\+|00)/.test(p) && !/^(00)?972/.test(digits) && /^\d{10,15}$/.test(digits.replace(/^00/, ''));
}

export type FieldError = { field: string; label: string; message: string };

const REQUIRED: [field: string, label: string][] = [
  ['first_name', 'שם פרטי'], ['last_name', 'שם משפחה'], ['gender', 'בן או בת'], ['birth_date', 'גיל'],
  ['branch_id', 'סניף'], ['requested_instrument_id', 'כלי'],
];

/** value: הערך של כל שדה בטופס. hasPhone: כבר שמור איש קשר עם טלפון תקין */
export function studentErrors(value: (field: string) => string, hasPhone: boolean): FieldError[] {
  const v = (f: string) => value(f).trim();
  const out: FieldError[] = REQUIRED.filter(([f]) => !v(f)).map(([field, label]) => ({ field, label, message: 'שדה חובה' }));
  const phone = v('contact_phone');
  if (phone && !validPhone(phone)) out.push({ field: 'contact_phone', label: 'טלפון', message: 'מספר הטלפון לא תקין' });
  else if (!phone && !hasPhone) out.push({ field: 'contact_phone', label: 'טלפון של איש קשר', message: 'צריך לפחות מספר טלפון אחד' });
  if (!v('referral_name') !== !v('referral_id_number')) {
    out.push({
      field: v('referral_name') ? 'referral_id_number' : 'referral_name', label: 'פרטי ההפניה', message: 'צריך למלא גם שם וגם ת"ז, או להשאיר את שניהם ריקים',
    });
  }
  return out;
}
