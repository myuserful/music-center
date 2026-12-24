import Link from 'next/link';
import { Empty, Flash, PageHead, StatusBadge, type SP } from '@/components/ui';
import {
  DAYS, DEFAULT_LANGUAGE, GENDER_LABELS, HEALTH_FUND_LABELS, inactiveText, STUDENT_STATUS_LABELS, STUDENT_STATUSES, type Gender, type HealthFund, type StudentStatus,
} from '@/lib/constants';
import { shekel } from '@/lib/billing';
import { loadAll, loadBilling } from '@/lib/data';
import { can } from '@/lib/roles';
import { DEBT_FILTER_LABELS, studentDebts, type DebtFilter } from '@/lib/studentDebts';
import { createClient } from '@/lib/supabase/server';
import { ageLabel } from '@/lib/age';
import { filterStudents, queryString, studentFilters } from '@/lib/filters';
import { fullName, lessonWhen } from '@/lib/types';

export default async function StudentsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const f = studentFilters(sp);
  const { q, branch, gender, fund, plan, status, review, wait } = f;
  const db = await createClient();
  // סינון החובות: רק למי שיש הרשאה לתשלומים. החשבונות נטענים רק כשהסינון נבחר
  const canDebts = await can('payments');
  const [all, billing] = await Promise.all([loadAll(db), canDebts && f.debt ? loadBilling(db) : null]);
  const { maps } = all;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const debts = billing ? studentDebts(billing, today) : undefined;

  const students = filterStudents(all, f, debts);
  const debtSum = students.reduce((n, s) => {
    const d = debts?.get(s.id);
    return d ? { money: n.money + d.money + d.maccabi, commitments: n.commitments + d.commitments } : n;
  }, { money: 0, commitments: 0 });
  const debtText = [
    debtSum.money > 0 && `חוב של ${shekel(debtSum.money)}`, debtSum.commitments > 0 && `חסרות ${debtSum.commitments} התחייבויות`,
  ].filter(Boolean).join(' · ');
  // סוגי המנוי שיש בפועל אצל התלמידים, לפי קופה
  const plans = (Object.keys(HEALTH_FUND_LABELS) as HealthFund[]).map((h) => ({
    fund: h, names: [...new Set(all.students.filter((s) => s.health_fund === h && s.health_plan).map((s) => s.health_plan))].sort((a, b) => a.localeCompare(b, 'he')),
  })).filter((p) => p.names.length > 0);

  return (
    <>
      <PageHead title="תלמידים" sub={`${students.length} תלמידים${debtText && ` · ${debtText}`}`}>
        <Link className="btn" href="/students?status=waiting">
          רשימת המתנה ({all.students.filter((s) => s.status === 'waiting').length})
        </Link>
        <a className="btn" href={`/students/export${queryString(sp)}`} download>הורדה לאקסל</a>
        <Link className="btn btn-primary" href="/students/new">+ תלמיד/ה חדש/ה</Link>
      </PageHead>
      <Flash sp={sp} />

      <form className="filters card">
        <label>חיפוש (שם, ת"ז, הורה או טלפון)<input name="q" defaultValue={q} /></label>
        <label>
          סניף
          <select name="branch" defaultValue={branch ?? ''}>
            <option value="">הכל</option>
            {all.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>
          מין
          <select name="gender" defaultValue={gender}>
            <option value="">הכל</option>
            {(Object.keys(GENDER_LABELS) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
          </select>
        </label>
        <label>
          קופת חולים
          <select name="fund" defaultValue={fund}>
            <option value="">הכל</option>
            {(Object.keys(HEALTH_FUND_LABELS) as HealthFund[]).map((h) => <option key={h} value={h}>{HEALTH_FUND_LABELS[h]}</option>)}
            <option value="none">לא הוגדרה קופה</option>
          </select>
        </label>
        <label>
          סוג מנוי בקופה
          <select name="plan" defaultValue={plan}>
            <option value="">הכל</option>
            {plans.map((p) => (
              <optgroup key={p.fund} label={HEALTH_FUND_LABELS[p.fund]}>
                {p.names.map((n) => <option key={n} value={`${p.fund}|${n}`}>{n}</option>)}
              </optgroup>
            ))}
            <option value="none">לא הוגדר סוג</option>
          </select>
        </label>
        {canDebts && (
          <label>
            חובות
            <select name="debt" defaultValue={f.debt}>
              <option value="">הכל</option>
              {(Object.keys(DEBT_FILTER_LABELS) as DebtFilter[]).map((d) => <option key={d} value={d}>{DEBT_FILTER_LABELS[d]}</option>)}
            </select>
          </label>
        )}
        <label>
          סטטוס
          <select name="status" defaultValue={status}>
            <option value="">{debts ? 'הכל, גם לא פעילים' : 'פעילים, מתלבטים וממתינים'}</option>
            {STUDENT_STATUSES.map((x) => <option key={x} value={x}>{STUDENT_STATUS_LABELS[x]}</option>)}
            <option value="all">הכל</option>
          </select>
        </label>
        <label>
          ממתין/ה ל...
          <input name="wait" defaultValue={wait} list="wait-words" placeholder="למשל: אורגן שני" />
          <datalist id="wait-words">
            {[...all.instruments.map((i) => i.name), ...DAYS.slice(0, 6)].map((w) => <option key={w} value={w} />)}
          </datalist>
        </label>
        <label className="check"><input type="checkbox" name="review" value="1" defaultChecked={review} /> רק לבדיקה</label>
        <button className="btn">סינון</button>
      </form>

      <section className="card table-wrap">
        {students.length === 0 ? <Empty>לא נמצאו תלמידים</Empty> : (
          <table>
            <thead><tr><th>שם</th>{debts && <th>חובות</th>}<th>סטטוס</th><th>גיל</th><th>מקום לימודים</th><th>סניף</th><th>קופה</th><th>איש קשר</th><th>שיבוצים</th><th>בדיקה</th></tr></thead>
            <tbody>
              {students.map((s) => {
                const c = all.primaryContact(s.id);
                const lessons = all.lessons.filter((l) => l.student_id === s.id);
                const d = debts?.get(s.id);
                const enr = all.enrollments.filter((e) => e.student_id === s.id);
                return (
                  <tr key={s.id} className={s.status === 'inactive' ? 'inactive' : ''}>
                    <td><Link href={`/students/${s.id}`}><strong>{fullName(s) || '(ללא שם)'}</strong></Link>
                      {s.language && s.language !== DEFAULT_LANGUAGE && <div className="muted">{s.language}</div>}
                    </td>
                    {debts && (
                      <td>
                        <Link href={`/students/${s.id}#account`}>
                          {!!d?.money && <div><strong className="fin-neg">{shekel(d.money)}</strong></div>}
                          {!!d?.maccabi && <div><strong className="fin-neg">{shekel(d.maccabi)}</strong> זיכוי מכבי באיחור</div>}
                          {!!d?.commitments && <div>{d.commitments === 1 ? 'חסרה התחייבות אחת' : `חסרות ${d.commitments} התחייבויות`}</div>}
                          {!!d?.deposits && <div className="muted">{d.deposits} פיקדונות בלי התחייבות</div>}
                        </Link>
                      </td>
                    )}
                    <td>
                      <span className={`badge badge-student-${s.status}`}>{STUDENT_STATUS_LABELS[s.status]}</span>
                      {s.status === 'waiting' && s.waiting_reason && <div className="muted waiting-reason">{s.waiting_reason}</div>}
                      {s.status === 'inactive' && inactiveText(s) && <div className="muted waiting-reason">{inactiveText(s)}</div>}
                    </td>
                    <td title={s.birth_date_approx ? 'גיל משוער' : undefined}>{ageLabel(s.birth_date, s.birth_date_approx)}</td>
                    <td>{s.school}</td>
                    <td>{s.branch_id ? maps.branch.get(s.branch_id)?.name : ''}</td>
                    <td>
                      {s.health_fund && HEALTH_FUND_LABELS[s.health_fund]}{s.health_plan && ` · ${s.health_plan}`}
                      {s.health_fund && s.health_fund !== 'private' && !s.has_referral && <span className="badge badge-muted">חסרה הפניה</span>}
                    </td>
                    <td>
                      {c ? <>{c.name} · <span dir="ltr">{c.phone}</span></> : ''}
                      {/* רק כשהשדה קיים (אחרי 0044) ולא סומן */}
                      {s.status === 'active' && s.contract_signed === false && <span className="badge badge-muted">חסר חוזה</span>}
                      {s.status === 'active' && s.card_on_file === false && <span className="badge badge-muted">אין אשראי</span>}
                    </td>
                    <td>
                      {lessons.length + enr.length === 0 && <span className="badge badge-muted">ללא שיבוץ</span>}
                      {lessons.map((l) => (
                        <div key={l.id}>
                          {maps.instrument.get(l.instrument_id)?.name} · {lessonWhen(l)} <StatusBadge status={l.status} />
                        </div>
                      ))}
                      {enr.map((e) => (
                        <div key={`e${e.id}`}>{maps.choir.get(e.choir_id)?.name} <StatusBadge status={e.status} /></div>
                      ))}
                    </td>
                    <td>{s.needs_review ? <span className="badge badge-review">לבדיקה</span> : <span className="muted">מאומת</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
