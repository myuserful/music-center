/**
 * מועדי הגשה לקופות: עד איזה יום בחודש מגישים לכל קופה את החודש הקודם.
 * בכל חודש נוצרת לבד משימה עם דד ליין, כמה ימים לפני המועד (ensureFundDeadlines, בכניסה למסך הראשי ולמשימות).
 */
import { addMonths, monthLabel } from './billing';
import { HEALTH_FUND_LABELS, type Assignee } from './constants';
import { isMissing, occurrenceDate } from './recurring';
import type { DB } from './supabase/server';
import { daysUntil } from './tasks';

export type DeadlineFund = 'leumit' | 'clalit' | 'maccabi' | 'meuhedet';
export const DEADLINE_FUNDS: DeadlineFund[] = ['leumit', 'clalit', 'maccabi', 'meuhedet'];
export const FUND_DEADLINES_MISSING = 'צריך להריץ את 0074_fund_deadlines.sql ב-Supabase';

export type FundDeadline = {
  fund: DeadlineFund;
  /** היום בחודש שאחרי החודש שמגישים עליו. null = לא נקבע, אין תזכורת */
  deadline_day: number | null;
  remind_days: number;
  assignee: Assignee;
  notes: string;
};
export type FundDeadlineRun = { fund: DeadlineFund; month: string; task_id?: number | null };

/** מה עושים בכל קופה (נכנס לתיאור המשימה) */
export const FUND_DEADLINE_HINTS: Record<DeadlineFund, string> = {
  leumit: 'מגישים בדיווחית (לאומית אקסטרנט), בלשונית "הפקת חיוב". כל חודש בנפרד, בלי לצבור חודשים.',
  clalit: 'מגישים לכללית את ההתחייבויות והשיעורים של החודש.',
  maccabi: 'שולחים תזכורת להורים במכבי להגיש את הקבלות לקבלת ההחזר.',
  meuhedet: 'מגישים למאוחדת את ההתחייבויות והשיעורים של החודש.',
};

/** כותרת המשימה של החודש */
export function deadlineTitle(fund: DeadlineFund, month: string): string {
  return fund === 'maccabi'
    ? `להזכיר להורים במכבי להגיש את הקבלות של ${monthLabel(month)}`
    : `להגיש ל${HEALTH_FUND_LABELS[fund]} את ${monthLabel(month)}`;
}

/** המועד האחרון להגשה של חודש (YYYY-MM-01): היום שנקבע בחודש שאחריו. 31 בחודש קצר = היום האחרון */
export const deadlineFor = (month: string, day: number) => occurrenceDate(addMonths(month, 1), day);

/** היום שבו מתחילים להזכיר */
export function remindFrom(deadline: string, remindDays: number): string {
  const d = new Date(`${deadline}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - remindDays);
  return d.toISOString().slice(0, 10);
}

export type DueReminder = { setting: FundDeadline; month: string; deadline: string };

/**
 * החודשים שצריך ליצור להם משימה היום: מהיום שמתחילים להזכיר ועד המועד עצמו, ורק אם עוד לא נוצרה.
 * לא משלימים חודשים שהמועד שלהם עבר (משימה באיחור אחרי שנקבע מועד חדש רק מבלבלת)
 */
export function dueReminders(settings: FundDeadline[], runs: FundDeadlineRun[], today: string): DueReminder[] {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const done = new Set(runs.map((r) => `${r.fund}:${r.month.slice(0, 10)}`));
  const out: DueReminder[] = [];
  for (const s of settings) {
    if (!s.deadline_day) continue;
    for (const month of [addMonths(thisMonth, -1), thisMonth]) {
      const deadline = deadlineFor(month, s.deadline_day);
      if (done.has(`${s.fund}:${month}`)) continue;
      if (remindFrom(deadline, s.remind_days) <= today && today <= deadline) out.push({ setting: s, month, deadline });
    }
  }
  return out;
}

/** המועד הקרוב של קופה (שעוד לא עבר) */
export function nextDeadline(s: FundDeadline, today: string): { month: string; deadline: string } | null {
  if (!s.deadline_day) return null;
  const thisMonth = `${today.slice(0, 7)}-01`;
  for (const month of [addMonths(thisMonth, -1), thisMonth]) {
    const deadline = deadlineFor(month, s.deadline_day);
    if (deadline >= today) return { month, deadline };
  }
  return null;
}

/**
 * יוצר את משימות ההגשה שהגיע זמנן. קודם נרשם החודש ב-fund_deadline_runs (מפתח ראשי),
 * כך ששתי כניסות במקביל לא יוצרות פעמיים. לפני 0074, או בלי הרשאה למשימות: לא עושה כלום
 */
export async function ensureFundDeadlines(db: DB, today: string): Promise<void> {
  const [s, r] = await Promise.all([
    db.from('fund_deadlines').select('*'),
    db.from('fund_deadline_runs').select('fund, month'),
  ]);
  if (s.error || r.error) return;
  const due = dueReminders(s.data as FundDeadline[], r.data as FundDeadlineRun[], today);
  for (const d of due) {
    const claim = await db.from('fund_deadline_runs').insert({ fund: d.setting.fund, month: d.month });
    if (claim.error) continue; // כבר נוצרה (23505), או שאין הרשאה
    const description = [FUND_DEADLINE_HINTS[d.setting.fund], d.setting.notes].filter(Boolean).join('\n');
    const task = await db.from('tasks').insert({
      title: deadlineTitle(d.setting.fund, d.month), due_date: d.deadline, description,
      task_type: 'admin', urgency: 'normal', assignee: d.setting.assignee, status: 'todo', position: Date.now(),
    }).select('id').single();
    if (task.error) {
      await db.from('fund_deadline_runs').delete().eq('fund', d.setting.fund).eq('month', d.month);
      continue;
    }
    await db.from('fund_deadline_runs').update({ task_id: task.data.id }).eq('fund', d.setting.fund).eq('month', d.month);
  }
}

export type DeadlineRow = {
  fund: DeadlineFund; month: string; deadline: string; days: number;
  /** המשימה של החודש, אם כבר נוצרה */
  taskId: number | null; done: boolean;
};

/**
 * מה מוצג במסך הראשי: לכל קופה שנקבע לה מועד, משימות הגשה שעוד פתוחות (גם באיחור),
 * ואם אין, המועד הקרוב. משימה שסומנה כהסתיימה = הוגש
 */
export async function loadDeadlineRows(db: DB, today: string): Promise<{ rows: DeadlineRow[]; missing: boolean }> {
  const [s, r] = await Promise.all([
    db.from('fund_deadlines').select('*'),
    db.from('fund_deadline_runs').select('fund, month, task_id, tasks(status, due_date)'),
  ]);
  if (s.error || r.error) return { rows: [], missing: isMissing(s.error) || isMissing(r.error) };
  type Run = FundDeadlineRun & { tasks: { status: string; due_date: string | null } | null };
  const runs = (r.data ?? []) as unknown as Run[];
  const rows: DeadlineRow[] = [];
  for (const setting of DEADLINE_FUNDS.map((f) => (s.data as FundDeadline[]).find((x) => x.fund === f)).filter((x): x is FundDeadline => !!x?.deadline_day)) {
    const mine = runs.filter((x) => x.fund === setting.fund);
    const open = mine.filter((x) => x.tasks && x.tasks.status !== 'done')
      .map((x) => ({ month: x.month.slice(0, 10), deadline: x.tasks!.due_date ?? deadlineFor(x.month.slice(0, 10), setting.deadline_day!), taskId: x.task_id ?? null }));
    for (const o of open) rows.push({ fund: setting.fund, ...o, days: daysUntil(o.deadline, today), done: false });
    if (open.length) continue;
    const next = nextDeadline(setting, today);
    if (!next) continue;
    const run = mine.find((x) => x.month.slice(0, 10) === next.month);
    rows.push({ fund: setting.fund, ...next, days: daysUntil(next.deadline, today), taskId: run?.task_id ?? null, done: !!run?.tasks && run.tasks.status === 'done' });
  }
  return { rows: rows.sort((a, b) => a.deadline.localeCompare(b.deadline)), missing: false };
}
