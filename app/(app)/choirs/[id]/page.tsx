import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '@/components/ConfirmButton';
import { BackLink, Empty, Flash, one, PageHead, RoomOptions, StatusActions, StatusBadge, type SP } from '@/components/ui';
import {
  addEnrollment, deleteChoir, deleteEnrollment, saveChoir, setEnrollmentStatus,
} from '@/lib/actions/assignments';
import { saveChoirSession } from '@/lib/actions/day';
import { ATTENDANCE_LABELS, BOARD_DAYS, CHOIR_CAPACITY, CHOIR_INSTRUMENT, DAYS, STATUS_LABELS, STATUSES } from '@/lib/constants';
import { addDays, dayLabel, israelToday, validDate, weekdayOf } from '@/lib/day';
import { loadAll } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { hhmm, TIME_OPTIONS } from '@/lib/time';
import { fullName, type Choir, type DayLesson } from '@/lib/types';
import type { DB } from '@/lib/supabase/server';

export default async function ChoirPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const db = await createClient();
  const all = await loadAll(db);
  const { maps } = all;
  const isNew = id === 'new';
  const c: Partial<Choir> | undefined = isNew ? { name: '', notes: '' } : maps.choir.get(Number(id));
  if (!c) notFound();

  const choirInstrument = all.instruments.find((i) => i.name === CHOIR_INSTRUMENT);
  const choirTeachers = all.teachers.filter(
    (t) => (t.active || t.id === c.teacher_id) && choirInstrument && all.teacherInstrumentIds(t.id).includes(choirInstrument.id),
  );
  const here = `/choirs/${id}`;
  const members = all.enrollments.filter((e) => e.choir_id === c.id);
  const memberIds = new Set(members.map((e) => e.student_id));
  const candidates = all.students.filter((s) => s.status !== 'inactive' && !memberIds.has(s.id));
  const full = members.length >= CHOIR_CAPACITY;

  return (
    <>
      <BackLink href="/choirs">כל המקהלות</BackLink>
      <PageHead title={isNew ? 'מקהלה חדשה' : c.name!}>
        {!isNew && <Link className="btn" href={`/choirs/print?choir=${id}`}>🖨️ הדפסת רשימה</Link>}
      </PageHead>
      <Flash sp={sp} />

      <form action={saveChoir} className="card">
        {!isNew && <input type="hidden" name="id" value={id} />}
        <div className="form-grid">
          <label>שם המקהלה<input name="name" defaultValue={c.name} required /></label>
          <label>
            מורה
            <select name="teacher_id" defaultValue={c.teacher_id ?? ''} required>
              <option value="">בחירה...</option>
              {choirTeachers.map((t) => <option key={t.id} value={t.id}>{fullName(t)}</option>)}
            </select>
          </label>
          <label>
            חדר
            <select name="room_id" defaultValue={c.room_id ?? ''} required>
              <option value="">בחירה...</option>
              <RoomOptions branches={all.branches} rooms={all.rooms} />
            </select>
          </label>
          <label>
            יום
            <select name="weekday" defaultValue={c.weekday ?? ''} required>
              <option value="">בחירה...</option>
              {BOARD_DAYS.map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
            </select>
          </label>
          <label>
            משעה
            <select name="start_time" defaultValue={c.start_time ? hhmm(c.start_time) : '16:00'}>
              {TIME_OPTIONS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label>
            עד שעה
            <select name="end_time" defaultValue={c.end_time ? hhmm(c.end_time) : '17:00'}>
              {TIME_OPTIONS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label>מחיר פרטי לחודש<input name="price_private" type="number" min="0" defaultValue={c.price_private ?? ''} /></label>
          <label>מכבי: חלק 1<input name="price_maccabi_1" type="number" min="0" defaultValue={c.price_maccabi_1 ?? ''} /></label>
          <label>מכבי: חלק 2 (אחרי החזר)<input name="price_maccabi_2" type="number" min="0" defaultValue={c.price_maccabi_2 ?? ''} /></label>
          <label>התחייבויות בחודש<input name="commitments" type="number" min="0" defaultValue={c.commitments ?? ''} /></label>
          <label className="wide">הערות<textarea name="notes" defaultValue={c.notes} /></label>
        </div>
        {choirTeachers.length === 0 && (
          <p className="muted">אין מורים עם הכלי &quot;{CHOIR_INSTRUMENT}&quot;. יש לסמן אותו בכרטיס המורה.</p>
        )}
        <div className="form-foot"><button className="btn btn-primary">שמירה</button></div>
      </form>

      {!isNew && (
        <>
          <section className="card">
            <h2>ילדים במקהלה ({members.length}/{CHOIR_CAPACITY})</h2>
            <div className={`capacity ${full ? 'full' : ''}`} style={{ marginBottom: 12 }}>
              <span style={{ width: `${(members.length / CHOIR_CAPACITY) * 100}%` }} />
            </div>
            {members.length === 0 ? <Empty>אין ילדים רשומים</Empty> : (
              <ul className="list">
                {members.map((e) => {
                  const contact = all.primaryContact(e.student_id);
                  return (
                    <li key={e.id}>
                      <span>
                        <Link href={`/students/${e.student_id}`}>{fullName(maps.student.get(e.student_id))}</Link>
                        {contact && <span className="muted"> · {contact.name} <span dir="ltr">{contact.phone}</span></span>}
                      </span>
                      <StatusBadge status={e.status} />
                      <StatusActions id={e.id} status={e.status} back={here} setAction={setEnrollmentStatus} deleteAction={deleteEnrollment} />
                    </li>
                  );
                })}
              </ul>
            )}
            {full ? <p className="muted">המקהלה מלאה.</p> : (
              <form action={addEnrollment} className="row-form" style={{ marginTop: 12 }}>
                <input type="hidden" name="choir_id" value={id} />
                <input type="hidden" name="back" value={here} />
                <select name="student_id" required aria-label="תלמיד/ה">
                  <option value="">בחירת תלמיד/ה...</option>
                  {candidates.map((s) => <option key={s.id} value={s.id}>{fullName(s)}</option>)}
                </select>
                <select name="status" aria-label="סטטוס">
                  {STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABELS[x]}</option>)}
                </select>
                <button className="btn btn-xs btn-primary">+ רישום</button>
              </form>
            )}
          </section>

          <ChoirSessions
            db={db} choir={c as Choir} session={one(sp.session)}
            members={members.map((e) => e.student_id)} studentName={(id) => fullName(maps.student.get(id))}
          />

          <form action={deleteChoir}>
            <input type="hidden" name="id" value={id} />
            <ConfirmButton className="btn btn-danger" message="למחוק את המקהלה וכל הרישומים אליה?">מחיקת מקהלה</ConfirmButton>
          </form>
        </>
      )}
    </>
  );
}

const SESSION_ATTENDANCES = ['present', 'absent', 'cancelled'] as const;

/**
 * מפגשים שעברו: השלמה של מפגש מקהלה (מי הגיעה ומי לא) בלי לפתוח את היום בסגירת יום.
 * מחייב רק את מי שהגיעה, ונוגע רק במקהלה הזו
 */
async function ChoirSessions({ db, choir, session, members, studentName }: {
  db: DB; choir: Choir; session: string; members: number[]; studentName: (id: number) => string;
}) {
  const [saved, settings] = await Promise.all([
    db.from('day_lessons').select('*').eq('choir_id', choir.id),
    db.from('billing_settings').select('auto_close_from').single(),
  ]);
  if (saved.error) {
    return <section className="card" id="sessions"><h2>מפגשים שעברו</h2><p className="muted">צריך להריץ את 0069_choir_days.sql ב-Supabase.</p></section>;
  }
  const rows = saved.data as DayLesson[];
  const today = israelToday();
  // כל הימים של המקהלה מאז שהתחילו לעבוד עם סגירת יום, ועוד ימים שנרשמו בהם מפגשים
  let d = (settings.data?.auto_close_from as string | undefined) ?? addDays(today, -56);
  while (weekdayOf(d) !== choir.weekday) d = addDays(d, 1);
  const dates = new Set(rows.map((r) => r.lesson_date));
  for (; d < today; d = addDays(d, 7)) dates.add(d);
  const list = [...dates].sort().reverse();
  const of = (date: string) => rows.filter((r) => r.lesson_date === date);
  const picked = validDate(session) && session < today ? session : null;
  const pickedRows = picked ? of(picked) : [];
  const students = pickedRows.length ? pickedRows.map((r) => r.student_id) : members;
  const attendance = (id: number) => pickedRows.find((r) => r.student_id === id)?.attendance ?? 'present';

  return (
    <section className="card" id="sessions">
      <h2>מפגשים שעברו</h2>
      <p className="muted">
        השלמת מפגש שעבר בלי לפתוח את היום: מסמנים מי לא הגיעה, ורק מי שהגיעה מחויבת לפי מסלול התשלום שלה (כל מפגש רביעי חינם).
        מפגש של היום מסמנים בסגירת יום.
      </p>
      <ul className="choir-sessions">
        {list.map((date) => {
          const r = of(date);
          const came = r.filter((x) => x.attendance === 'present').length;
          return (
            <li key={date}>
              <a href={`?session=${date}#sessions`} className={date === picked ? 'on' : ''}>{dayLabel(date)}</a>
              {r.length
                ? <span className="badge badge-confirmed">נרשם: {came} הגיעו{r.length - came ? `, ${r.length - came} לא` : ''}</span>
                : <span className="badge badge-muted">לא נרשם</span>}
            </li>
          );
        })}
      </ul>
      <form method="get" className="row-form" action="#sessions">
        <label>תאריך אחר <input type="date" name="session" max={addDays(today, -1)} defaultValue={picked ?? ''} /></label>
        <button className="btn btn-xs">בחירה</button>
      </form>

      {picked && (
        <form action={saveChoirSession} className="choir-session-form">
          <input type="hidden" name="choir_id" value={choir.id} />
          <input type="hidden" name="date" value={picked} />
          <h3>{dayLabel(picked)}{pickedRows.length ? ' (נרשם)' : ''}</h3>
          {students.length === 0 ? <Empty>אין תלמידות במקהלה</Empty> : (
            <table className="day-table">
              <thead><tr><th>תלמידה</th><th>נוכחות</th></tr></thead>
              <tbody>
                {students.map((id) => (
                  <tr key={id}>
                    <td><input type="hidden" name="student" value={id} /><strong>{studentName(id)}</strong></td>
                    <td>
                      <div className="att-radio">
                        {SESSION_ATTENDANCES.map((a) => (
                          <label key={a} className="check">
                            <input type="radio" name={`att_${id}`} value={a} defaultChecked={attendance(id) === a} />
                            {ATTENDANCE_LABELS[a]}
                          </label>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="form-foot">
            {students.length > 0 && <button className="btn btn-primary">שמירה וחיוב</button>}
            {pickedRows.length > 0 && (
              <ConfirmButton
                className="btn btn-danger" name="remove" value="1"
                message={`להסיר את המפגש של ${dayLabel(picked)}? השורות שלו והחיובים של התלמידות יימחקו`}
              >
                המפגש לא התקיים
              </ConfirmButton>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
