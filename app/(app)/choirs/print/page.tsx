import { BackLink, Empty, one, PageHead, type SP } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';
import { ageLabel } from '@/lib/age';
import { CHOIR_CAPACITY, DAYS, STATUS_LABELS } from '@/lib/constants';
import { loadAll } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { hhmm } from '@/lib/time';
import { fullName } from '@/lib/types';

/** רשימת תלמידות המקהלה להדפסה: דף לכל מקהלה, עם שם, גיל, בית ספר וטלפונים */
export default async function ChoirPrintPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const all = await loadAll(await createClient());
  const { maps } = all;

  const choirId = Number(one(sp.choir)) || null;
  const finalOnly = one(sp.final) === '1';

  const choirs = all.choirs
    .filter((c) => !choirId || c.id === choirId)
    .sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time));

  const membersOf = (cid: number) => all.enrollments
    .filter((e) => e.choir_id === cid && (!finalOnly || e.status === 'confirmed'))
    .map((e) => ({ e, s: maps.student.get(e.student_id) }))
    .sort((a, b) => fullName(a.s).localeCompare(fullName(b.s), 'he'));

  const phones = (studentId: number) => all.contacts
    .filter((c) => c.student_id === studentId && c.phone)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((c) => ({ id: c.id, label: c.relation || c.name, phone: c.phone }));

  const total = choirs.reduce((n, c) => n + membersOf(c.id).length, 0);
  const today = new Date().toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' });

  return (
    <>
      <div className="no-print">
        <BackLink href="/choirs">כל המקהלות</BackLink>
        <PageHead title="רשימות מקהלה להדפסה" sub={`${choirs.length} מקהלות · ${total} תלמידות · כל מקהלה בדף נפרד`}>
          <PrintButton />
        </PageHead>

        <form className="filters card">
          <label>
            מקהלה
            <select name="choir" defaultValue={choirId ?? ''}>
              <option value="">כל המקהלות</option>
              {all.choirs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" name="final" value="1" defaultChecked={finalOnly} /> רק רישומים סופיים</label>
          <button className="btn">הצגה</button>
        </form>
      </div>

      {choirs.length === 0 && <Empty>אין מקהלות</Empty>}

      {choirs.map((c) => {
        const members = membersOf(c.id);
        return (
          <section key={c.id} className="card print-sheet">
            <div className="print-head">
              <h2>מקהלה · {c.name}</h2>
              <span className="muted">הודפס {today}</span>
            </div>
            <div className="muted" style={{ marginBottom: 8 }}>
              יום {DAYS[c.weekday]} {hhmm(c.start_time)}-{hhmm(c.end_time)} · {all.roomLabel(c.room_id)}
              {' · '}מורה: {fullName(maps.teacher.get(c.teacher_id))}
              {' · '}{members.length}/{CHOIR_CAPACITY} תלמידות
            </div>

            {members.length === 0 ? <Empty>אין תלמידות רשומות</Empty> : (
              <table className="print-table">
                <thead>
                  <tr><th>מס׳</th><th>שם</th><th>גיל</th><th>בית ספר</th><th>טלפונים</th><th>סטטוס</th></tr>
                </thead>
                <tbody>
                  {members.map(({ e, s }, i) => (
                    <tr key={e.id}>
                      <td className="nowrap">{i + 1}</td>
                      <td><strong>{fullName(s)}</strong></td>
                      <td className="nowrap">{s ? ageLabel(s.birth_date, s.birth_date_approx) : ''}</td>
                      <td>{s?.school}</td>
                      <td>
                        {phones(e.student_id).map((p) => (
                          <div key={p.id} className="nowrap">{p.label && `${p.label}: `}<span dir="ltr">{p.phone}</span></div>
                        ))}
                      </td>
                      <td>{e.status === 'confirmed' ? '' : STATUS_LABELS[e.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
    </>
  );
}
