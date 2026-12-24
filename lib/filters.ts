import type { Gender, HealthFund, Interest, StudentStatus, TeacherGender } from './constants';
import type { All } from './data';
import { isDebtFilter, matchesDebt, type StudentDebt } from './studentDebts';
import { fullName } from './types';

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** סינון תלמידים לפי פרמטרי הכתובת. משותף לדף ולייצוא לאקסל */
export function studentFilters(sp: Params) {
  const q = one(sp.q).trim();
  const debt = one(sp.debt);
  return {
    q,
    qDigits: q.replace(/\D/g, ''),
    branch: Number(one(sp.branch)) || null,
    gender: one(sp.gender) as Gender | '',
    // קופת חולים. "none" = לא הוגדרה קופה
    fund: one(sp.fund) as HealthFund | 'none' | '',
    // סוג המנוי בקופה: "maccabi|מכבי זהב". "none" = יש קופה ולא הוגדר סוג
    plan: one(sp.plan),
    // חובות: כסף, התחייבויות חסרות וכו'
    debt: isDebtFilter(debt) ? debt : '' as const,
    // ברירת מחדל: כולם חוץ מלא פעילים (פעילים, מתלבטים וממתינים). "all" = כולם
    status: one(sp.status) as StudentStatus | 'all' | '',
    review: one(sp.review) === '1',
    // רשימת המתנה: מילים שצריכות להופיע ב"ממתין/ה ל..." (למשל "אורגן שני")
    wait: one(sp.wait).trim(),
  };
}

/** debts: החובות של כל תלמיד/ה. חסר (למי שאין הרשאה לתשלומים) = סינון החובות לא פועל */
export function filterStudents(all: All, f: ReturnType<typeof studentFilters>, debts?: Map<number, StudentDebt>) {
  const { q, qDigits, branch, gender, fund, plan, status, review, wait } = f;
  const debt = debts ? f.debt : '';
  const waitWords = wait.split(/\s+/).filter(Boolean);
  return all.students.filter((s) =>
    // סינון חובות מציג גם לא פעילים (מי שעזב/ה ונשאר/ה חייב/ת).
    // חיפוש לפי "ממתין/ה ל..." מציג רק את רשימת ההמתנה (אלא אם נבחר סטטוס אחר)
    (status === 'all' || (status ? s.status === status : waitWords.length ? s.status === 'waiting' : debt ? true : s.status !== 'inactive')) &&
    waitWords.every((w) => (s.waiting_reason ?? '').includes(w)) &&
    (!review || s.needs_review) &&
    (!branch || s.branch_id === branch) &&
    (!gender || s.gender === gender) &&
    (!fund || (fund === 'none' ? !s.health_fund : s.health_fund === fund)) &&
    (!plan || (plan === 'none' ? !!s.health_fund && s.health_fund !== 'private' && !s.health_plan : `${s.health_fund}|${s.health_plan}` === plan)) &&
    (!debt || matchesDebt(debts!.get(s.id), debt)) &&
    (!q || fullName(s).includes(q) || s.id_number.includes(q) || all.contacts.some((c) => c.student_id === s.id && ((qDigits !== '' && c.phone.replace(/\D/g, '').includes(qDigits)) || c.name.includes(q)))),
  );
}

/** סינון מורים לפי פרמטרי הכתובת. משותף לדף ולייצוא לאקסל */
export function teacherFilters(sp: Params) {
  const q = one(sp.q).trim();
  return {
    q,
    qDigits: q.replace(/\D/g, ''),
    instrument: Number(one(sp.instrument)) || null,
    branch: Number(one(sp.branch)) || null,
    gender: one(sp.gender) as TeacherGender | '',
    // ברירת מחדל: רק מי שמעוניין/ת. "all" = הכל, "unknown" = עוד לא ידוע
    interest: (one(sp.interest) || 'yes') as Interest | 'unknown' | 'all',
    language: one(sp.language),
    youngBoys: one(sp.young_boys) === '1',
    showInactive: one(sp.inactive) === '1',
  };
}

export function filterTeachers(all: All, f: ReturnType<typeof teacherFilters>) {
  const { q, qDigits, instrument, branch, gender, interest, language, youngBoys, showInactive } = f;
  return all.teachers.filter((t) =>
    (showInactive || t.active) &&
    (!instrument || all.teacherInstrumentIds(t.id).includes(instrument)) &&
    (!branch || all.teacherBranchIds(t.id).includes(branch)) &&
    (!gender || t.gender === gender) &&
    (interest === 'all' || (interest === 'unknown' ? t.interest === null : t.interest === interest)) &&
    (!language || t.languages.includes(language)) &&
    (!youngBoys || t.teaches_young_boys) &&
    (!q || fullName(t).includes(q) || t.notes.includes(q) || (qDigits !== '' && t.phone.replace(/\D/g, '').includes(qDigits))),
  );
}

/** הפרמטרים הנוכחיים כמחרוזת לקישור (למשל לכפתור הייצוא) */
export function queryString(sp: Params): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (k === 'ok' || k === 'error') continue;
    for (const x of Array.isArray(v) ? v : v ? [v] : []) u.append(k, x);
  }
  const s = u.toString();
  return s ? `?${s}` : '';
}
