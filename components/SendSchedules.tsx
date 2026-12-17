'use client';

import { useRef, useState } from 'react';
import { sendSchedules, type SendResult } from '@/lib/actions/scheduleMails';
import { enoughStudents } from '@/lib/teacherSchedule';

export type SendRow = {
  id: number; name: string; email: string; html: string;
  hours: string; students: number;
  /** מזהה השליחה הקודמת כשהדף נטען, ריק = עוד לא נשלח */
  seen: string;
  /** changed = נשלח, ומאז המערכת השתנתה. unknown = השליחה התחילה ולא ידוע אם הסתיימה */
  state: 'new' | 'sent' | 'changed' | 'failed' | 'unknown';
  sentAt: string; error: string;
};

/** מסומנים מראש: מי שעוד לא קיבל/ה את המערכת המעודכנת */
const needsMail = (r: SendRow) => r.state === 'new' || r.state === 'changed' || r.state === 'failed';

const toTeachers = (n: number) => (n === 1 ? 'למורה אחד/ת' : `ל-${n} מורים`);

/** תצוגה מקדימה של המערכת לכל מורה, סימון למי לשלוח, אישור, ותוצאות השליחה */
export function SendSchedules({ date, label, rows, canSend }: { date: string; label: string; rows: SendRow[]; canSend: boolean }) {
  const sendable = rows.filter((r) => r.email && enoughStudents(r.students));
  const noEmail = rows.filter((r) => !r.email && enoughStudents(r.students));
  const few = rows.filter((r) => !enoughStudents(r.students));
  const [picked, setPicked] = useState(() => new Set(sendable.filter(needsMail).map((r) => r.id)));
  // גם בלי הרישום במסד (לפני 0071): מה שנשלח מהדף הזה
  const [sentNow, setSentNow] = useState(() => new Set<number>());
  const [result, setResult] = useState<SendResult | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false); // מיידי, גם לפני שהכפתור הספיק להינעל

  const chosen = sendable.filter((r) => picked.has(r.id));
  const again = chosen.filter((r) => sentNow.has(r.id) || r.state === 'sent' || r.state === 'unknown');

  // בלי form action: השליחה מתחילה רק מכאן, אחרי אישור, והסימונים לא מתאפסים אחריה
  async function send() {
    const warn = again.length ? `\n\nשימו לב: כבר נשלח קודם, ויישלח שוב: ${again.map((r) => r.name).join(', ')}.` : '';
    const who = chosen.length === 1 ? `ל${chosen[0].name}` : toTeachers(chosen.length);
    if (busy.current || !confirm(`לשלוח עכשיו מייל ${who} עם המערכת של ${label}?${warn}`)) return;
    const fd = new FormData();
    fd.set('date', date);
    for (const r of chosen) {
      fd.append('teacher', String(r.id));
      fd.set(`seen_${r.id}`, r.seen);
    }
    busy.current = true;
    setPending(true);
    setResult(null);
    try {
      const r = await sendSchedules(fd);
      setSentNow((s) => new Set([...s, ...r.sent.map((x) => x.id)]));
      // נשארים מסומנים רק מי שנכשלו, כדי לנסות שוב
      if (!r.error) setPicked(new Set(r.failed.map((x) => x.id)));
      setResult(r);
    } catch {
      setResult({ error: 'הקשר עם השרת נותק באמצע. ייתכן שחלק מהמיילים נשלחו: כדאי לרענן את הדף ולבדוק לפני ששולחים שוב', sent: [], failed: [], skipped: [] });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  const toggle = (id: number) => setPicked((p) => {
    const next = new Set(p);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <>
      {result && <Result r={result} />}
      <section className="card">
        <div className="day-head">
          <h2>יישלח במייל ({sendable.length})</h2>
          {sendable.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={send} disabled={!canSend || pending || chosen.length === 0}>
              {pending ? 'שולח…' : chosen.length === 0 ? 'לא סומנו מורים' : `שליחה ${toTeachers(chosen.length)} ✉`}
            </button>
          )}
        </div>
        {sendable.length === 0 ? <p className="muted">אין ביום הזה מורים עם מייל בכרטיס ויותר מתלמיד אחד</p> : (
          <ul className="send-list">
            {sendable.map((r) => (
              <li key={r.id}>
                <label className="check">
                  <input type="checkbox" checked={picked.has(r.id)} disabled={pending} onChange={() => toggle(r.id)} />
                  <strong>{r.name}</strong>
                </label>
                <span className="muted" dir="ltr">{r.email}</span>
                <State r={r} now={sentNow.has(r.id)} />
                <Preview r={r} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {noEmail.length > 0 && (
        <section className="card">
          <h2>אי אפשר לשלוח: אין מייל תקין בכרטיס ({noEmail.length})</h2>
          <p className="muted">לחיצה על השם פותחת את כרטיס המורה. אחרי שמוסיפים מייל ושומרים, מרעננים את הדף הזה.</p>
          <ul className="send-list">
            {noEmail.map((r) => (
              <li key={r.id}>
                <a href={`/teachers/${r.id}`} target="_blank" rel="noreferrer"><strong>{r.name}</strong></a>
                <Preview r={r} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {few.length > 0 && (
        <section className="card">
          <h2>לא נשלח: פחות משני תלמידים ביום הזה ({few.length})</h2>
          <ul className="send-list">
            {few.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong>
                <State r={r} now={false} />
                <Preview r={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function State({ r, now }: { r: SendRow; now: boolean }) {
  if (now && r.state !== 'changed') return <span className="badge badge-confirmed">נשלח עכשיו ✓</span>;
  if (r.state === 'sent') return <span className="badge badge-confirmed">נשלח {r.sentAt}</span>;
  if (r.state === 'changed') return <span className="badge badge-pending">השתנה מאז השליחה ({r.sentAt})</span>;
  if (r.state === 'failed') return <span className="badge badge-undecided" title={r.error}>השליחה נכשלה</span>;
  if (r.state === 'unknown') return <span className="badge badge-undecided">שליחה קודמת לא הסתיימה, ייתכן שהמייל הגיע</span>;
  return null;
}

/** המייל בדיוק כמו שהמורה יקבל/תקבל אותו (ה-HTML נבנה בשרת, וכל השמות בו עוברים escape) */
function Preview({ r }: { r: SendRow }) {
  return (
    <details className="send-preview">
      <summary>{r.hours ? <>{r.hours} · {r.students} תלמידים</> : 'אין שיעורים'} · הצגת המייל</summary>
      <div className="send-mail" dangerouslySetInnerHTML={{ __html: r.html }} />
    </details>
  );
}

function Result({ r }: { r: SendResult }) {
  if (r.error) return <div className="flash flash-error" role="alert">{r.error}</div>;
  return (
    <>
      {r.sent.length > 0 && (
        <div className="flash flash-ok" role="status">נשלח {toTeachers(r.sent.length)}: {r.sent.map((x) => x.name).join(', ')}</div>
      )}
      {r.failed.length > 0 && (
        <div className="flash flash-error" role="alert">
          לא נשלח {toTeachers(r.failed.length)}:
          <ul className="send-failed">{r.failed.map((x) => <li key={x.id}><strong>{x.name}</strong>: {x.reason}</li>)}</ul>
        </div>
      )}
      {r.skipped.length > 0 && (
        <div className="flash day-send-note" role="status">
          לא נשלח שוב {toTeachers(r.skipped.length)}, כי כבר נשלח בינתיים: {r.skipped.map((x) => x.name).join(', ')}
        </div>
      )}
    </>
  );
}
