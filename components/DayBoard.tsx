'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDayExtra, deleteDayExtra, moveStudent, reopenDay, saveDay, setDayTracks, setTeacherGap } from '@/lib/actions/day';
import { requestMakeup } from '@/lib/actions/makeup';
import { freeSlots } from '@/lib/makeup';
import { ConfirmButton } from './ConfirmButton';
import {
  ATTENDANCE_LABELS, ATTENDANCES, LESSON_MINUTES, PAYMENT_TRACK_LABELS, PAYMENT_TRACKS, STATUS_LABELS, type PaymentTrack, type Status,
} from '@/lib/constants';
import { dayLabel, gapMinutes, GAP_MAX_MINUTES, hoursLabel, taughtBy, teacherGaps, teacherPaidByRule, teacherWorkDay, unknownTrackStudents, type DayRow } from '@/lib/day';
import type { TeacherGapMark } from '@/lib/types';
import { fmt, TIME_OPTIONS, toMin } from '@/lib/time';

export type DayTeacher = {
  id: number; name: string; rows: DayRow[]; saved: boolean; closedAt: string | null; scheduledCount: number;
  instrumentIds: number[]; roomId: number | null; firstTime: string | null;
  /** תוספות זמן למורה ביום הזה (לשכר) */
  extras: { id: number; minutes: number; reason: string }[];
  /** תלמידים שהועברו מהיום הזה ליום אחר (חד-פעמי) */
  movedOut: { studentId: number; date: string; label: string; teacherId: number; time: string | null; teacher: string | null }[];
  /** המערכת הקבועה של היום (מי שהוסר/ה או הועבר/ה מפנה מקום) */
  scheduled: Pick<DayRow, 'student_id' | 'start_time' | 'choir_id'>[];
};
/** תלמיד/ה שממתין/ה להשלמת שיעור אצל מורה */
export type DayMakeup = { id: number; studentId: number; teacherId: number; missedDate: string | null; missedLabel: string; notes: string };
export type DayStudent = {
  id: number; name: string; active: boolean; phone: string; requested: number[]; track: PaymentTrack;
  lessons: { id: number; teacher_id: number; instrument_id: number; status: Status }[];
};
type Named = { id: number; name: string };
type Props = {
  date: string; teachers: DayTeacher[]; students: DayStudent[]; instruments: Named[];
  /** שמות המקהלות (לשורות של מפגש מקהלה) */
  choirs: Named[];
  /** כל המורים הפעילים, לבחירת ממלא/ת מקום */
  allTeachers: Named[];
  /** היום נסגר סופית: רק צפייה */
  locked: boolean;
  /** אפשר להעביר תלמיד/ה ליום אחר (0052 הורצה) */
  canMove: boolean;
  /** יום עתידי: אפשר לשמור, אבל לא לסגור (סגירה מחייבת את התלמידים) */
  future: boolean;
  /** חורים באמצע היום: הסימונים הידניים, ואורך כל מקהלה. missingGaps = אי אפשר לסמן עד 0072 */
  gapMarks: TeacherGapMark[]; missingGaps: boolean; choirMinutes: [number, number][];
  /** כל מי שממתין/ה להשלמה (של כל המורים). missingMakeups = עוד לא הורצה 0073 */
  makeups: DayMakeup[]; missingMakeups: boolean;
};

export function DayBoard({
  date, teachers, students, instruments, choirs, allTeachers, locked, canMove, future, gapMarks, missingGaps, choirMinutes, makeups, missingMakeups,
}: Props) {
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const instrumentName = useMemo(() => new Map(instruments.map((i) => [i.id, i.name])), [instruments]);
  const teacherName = useMemo(() => new Map(allTeachers.map((t) => [t.id, t.name])), [allTeachers]);
  const choirName = useMemo(() => new Map(choirs.map((c) => [c.id, c.name])), [choirs]);
  const gapOptions = useMemo(() => ({ lessonMinutes: LESSON_MINUTES, choirMinutes: new Map(choirMinutes), marks: gapMarks }), [choirMinutes, gapMarks]);
  return (
    <div className="day-cards">
      {teachers.map((t) => (
        // המפתח משתנה אחרי שמירה, כך שהעריכה מתחילה מחדש מהנתונים שנשמרו
        <TeacherDay
          key={`${t.id}:${t.closedAt}:${JSON.stringify(t.rows)}`}
          date={date} teacher={t} students={students} studentMap={studentMap}
          instruments={instruments} instrumentName={instrumentName} choirName={choirName}
          allTeachers={allTeachers} teacherName={teacherName} locked={locked} canMove={canMove} future={future}
          others={teachers.filter((x) => x.id !== t.id)} gapOptions={gapOptions} missingGaps={missingGaps}
          makeups={makeups.filter((m) => m.teacherId === t.id)} missingMakeups={missingMakeups}
        />
      ))}
    </div>
  );
}

type Row = DayRow & { key: number };
const CHOIR_ATTENDANCES = ATTENDANCES.filter((a) => a !== 'excused');
let nextKey = 1;
const strip = (rows: Row[]): DayRow[] => rows.map(({ key: _, ...r }) => r);
const fmtClosed = (iso: string) =>
  new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

function TeacherDay({
  date, teacher: t, students, studentMap, instruments, instrumentName, choirName, allTeachers, teacherName, locked, canMove, future,
  others, gapOptions, missingGaps, makeups, missingMakeups,
}: {
  date: string; teacher: DayTeacher; students: DayStudent[]; studentMap: Map<number, DayStudent>;
  instruments: Named[]; instrumentName: Map<number, string>; choirName: Map<number, string>; allTeachers: Named[]; teacherName: Map<number, string>;
  locked: boolean; canMove: boolean; future: boolean;
  /** שאר המורים של היום (מי שממלא/ת מקום אצל מורה אחר/ת לא בחור בזמן הזה) */
  others: DayTeacher[]; gapOptions: Parameters<typeof teacherGaps>[2]; missingGaps: boolean;
  /** הממתינים להשלמה אצל המורה הזה/ו */
  makeups: DayMakeup[]; missingMakeups: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => t.rows.map((r) => ({ ...r, key: nextKey++ })));
  const [query, setQuery] = useState('');
  // השורה שפתוחה בה העברה חד-פעמית ליום אחר
  const [moving, setMoving] = useState<number | null>(null);
  const dirty = JSON.stringify(strip(rows)) !== JSON.stringify(t.rows);
  const closed = t.closedAt !== null || locked;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (key: number, patch: Partial<DayRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // משולם למורה: לפי הכלל (הגיע/ה, לא הגיע/ה, ביטול מראש באמצע היום), אלא אם סומן ביד
  const payRow = (r: DayRow) => ({ attendance: r.attendance, start_time: r.start_time, who: r.substitute_id ?? t.id });
  const ruleFor = (r: DayRow) => teacherPaidByRule(payRow(r), rows.map(payRow));
  const isPaid = (r: DayRow) => r.teacher_paid ?? ruleFor(r);
  // סימון ידני שזהה לכלל לא נשמר כסימון (כך שאם הנוכחות משתנה, הכלל ממשיך לקבוע)
  const setPaid = (r: Row, v: boolean) => update(r.key, { teacher_paid: v === ruleFor(r) ? null : v });

  // חורים באמצע היום, לפי מה שבמסך. בכרטיס של מילוי מקום: החורים של ממלא/ת המקום
  const gapRow = (teacher: number) => (r: DayRow) => ({ ...r, id: 0, teacher_id: teacher, lesson_date: date });
  const ownRows = rows.map(gapRow(t.id));
  const gapRows = [...ownRows, ...others.flatMap((x) => x.rows.map(gapRow(x.id)))];
  const gaps = [...new Set(ownRows.map(taughtBy))].flatMap((who) => teacherGaps(gapRows, who, gapOptions).map((g) => ({ ...g, who })));

  // שעות העבודה של היום, לפי מה שבמסך: המורה, ומי שממלא/ת מקום בכרטיס הזה
  const work = [...new Set([...(t.extras.length ? [t.id] : []), ...ownRows.map(taughtBy)])].map((who) => ({
    who, ...teacherWorkDay(gapRows, who, gapOptions, (who === t.id ? t : others.find((x) => x.id === who))?.extras.reduce((n, e) => n + e.minutes, 0) ?? 0),
  }));

  const inDay = new Set(rows.map((r) => r.student_id));
  const q = query.trim();
  const matches = q.length < 2 ? [] : students
    .filter((s) => !inDay.has(s.id) && s.name.includes(q))
    .sort((a, b) => Number(b.active) - Number(a.active))
    .slice(0, 8);

  const add = (s: DayStudent, slot?: string) => {
    // שיעור קיים של התלמיד/ה אצל המורה הזה (למשל שיעור השלמה) - כדי שהחיוב יקושר אליו
    const lesson = s.lessons.find((l) => l.teacher_id === t.id);
    const known = [...s.lessons.map((l) => l.instrument_id), ...s.requested];
    const instrument = lesson?.instrument_id ?? known.find((i) => t.instrumentIds.includes(i)) ?? t.instrumentIds[0] ?? known[0] ?? null;
    const times = rows.map((r) => r.start_time).filter(Boolean).map((x) => toMin(x!));
    const start = slot ?? (times.length ? fmt(Math.max(...times) + 30) : t.firstTime);
    setRows((rs) => [...rs, {
      key: nextKey++, lesson_id: lesson?.id ?? null, student_id: s.id, instrument_id: instrument,
      start_time: start, room_id: t.roomId, attendance: 'present', notes: slot ? 'שיעור השלמה' : '',
      // מי שמתווסף/ת ביום של מילוי מקום מלא - אצל אותו/ה ממלא/ת מקום
      substitute_id: daySub,
      teacher_paid: null,
      // שיעור שנוסף ליום (השלמה וכו') לא נספר בסבב של שיעור בזוג
      pair: false,
      moved_from: null, moved_from_teacher: null, choir_id: null,
    }]);
    setQuery('');
  };

  // שיעורים להשלמה: מקום שהתפנה (ביטול, הסרה, העברה), ומי שממתין/ה להשלמה אצל המורה הזה/ו ועוד לא ביום
  const free = closed ? [] : freeSlots(t.scheduled, rows);
  const waiting = makeups.filter((m) => !inDay.has(m.studentId) && studentMap.has(m.studentId));
  const pendingToday = (studentId: number) => makeups.some((m) => m.studentId === studentId && m.missedDate === date);
  const madeUp = (studentId: number) => makeups.some((m) => m.studentId === studentId && m.missedDate !== date)
    && !t.scheduled.some((x) => x.student_id === studentId);

  // מילוי מקום לכל היום: כשכל השיעורים אצל אותו/ה ממלא/ת מקום
  const subs = [...new Set(rows.map((r) => r.substitute_id))];
  const daySub = rows.length > 0 && subs.length === 1 ? subs[0] : null;
  const mixedSubs = subs.length > 1;
  const substitutes = allTeachers.filter((x) => x.id !== t.id);
  const subName = (id: number | null) => (id ? teacherName.get(id) ?? '' : '');

  // תלמידים בלי מסלול תשלום: אי אפשר לסגור את היום עד שמעדכנים
  const noTrack = closed ? [] : unknownTrackStudents(rows, (id) => studentMap.get(id)?.track);

  // מי שלא הגיע/ה לשיעור (ביטל/ה, לא הגיע/ה, המורה ביטל/ה) ועוד לא סומן/ה להשלמה
  const wantsMakeup = (r: DayRow) => !missingMakeups && !locked && !future && !r.choir_id && r.attendance !== 'present' && !pendingToday(r.student_id);

  const counts = ATTENDANCES.map((a) => ({ a, n: rows.filter((r) => r.attendance === a).length })).filter((x) => x.n);
  const printHref = `/daily/print?date=${date}&teacher=${t.id}`;

  const studentCell = (r: DayRow) => {
    const s = studentMap.get(r.student_id);
    const lesson = s?.lessons.find((l) => l.id === r.lesson_id);
    return (
      <>
        {/* בלשונית חדשה, כדי ששינויים שלא נשמרו ביום לא ילכו לאיבוד */}
        <a href={`/students/${r.student_id}`} target="_blank" rel="noreferrer" className="day-student"><strong>{s?.name}</strong></a>
        {s?.phone && <div className="muted nowrap" dir="ltr">{s.phone}</div>}
        {r.moved_from ? (
          <span className="chip chip-sub" title="העברה חד-פעמית, מערכת השעות הקבועה לא השתנתה">
            הועבר/ה מ{dayLabel(r.moved_from)}
            {r.moved_from_teacher && r.moved_from_teacher !== t.id && ` (${teacherName.get(r.moved_from_teacher) ?? ''})`}
          </span>
        ) : r.choir_id ? (
          <span className="chip chip-choir" title="מפגש מקהלה: מחייבים רק מי שהגיעה, וכל מפגש רביעי חינם">🎵 מקהלה {choirName.get(r.choir_id) ?? ''}</span>
        ) : !r.lesson_id && <span className="chip chip-plain">נוסף ליום הזה</span>}
        {r.pair && <span className="chip chip-plain" title="שיעור בזוג: מכל 4 שיעורים, הרביעי חינם">👥 בזוג</span>}
        {!r.choir_id && pendingToday(r.student_id) && <span className="chip chip-makeup" title="סומן/ה שרוצה להשלים את השיעור הזה">🔁 ממתין/ה להשלמה</span>}
        {!r.choir_id && !r.moved_from && madeUp(r.student_id) && <span className="chip chip-makeup" title="יסומן שהושלם כששומרים את היום">🔁 שיעור השלמה</span>}
        {lesson && lesson.status !== 'confirmed' && <span className={`badge badge-${lesson.status}`}>{STATUS_LABELS[lesson.status]}</span>}
      </>
    );
  };

  return (
    <section id={`t${t.id}`} className={`card day-card${closed ? ' day-closed' : ''}`}>
      <div className="day-head">
        <div>
          <h2>{t.name}</h2>
          <span className="muted">
            {rows.length} תלמידים{counts.length > 0 && ' · '}
            {counts.map((x) => `${ATTENDANCE_LABELS[x.a]} ${x.n}`).join(' · ')}
            {rows.length !== t.scheduledCount && ` · במערכת הקבועה: ${t.scheduledCount}`}
          </span>
          {daySub && <div><span className="chip chip-sub">מילוי מקום: {subName(daySub)}</span></div>}
          {mixedSubs && <div><span className="chip chip-sub">מילוי מקום בחלק מהשיעורים</span></div>}
        </div>
        <div className="actions">
          {locked ? <span className="badge badge-confirmed">נסגר סופית 🔒</span>
            : closed ? <span className="badge badge-confirmed">נסגר ✓ {fmtClosed(t.closedAt!)}</span>
            : t.saved ? <span className="badge badge-undecided">נשמר, עדיין פתוח</span>
            : <span className="badge badge-muted">לא נשמר</span>}
          {closed ? (
            <a className="btn btn-xs" href={printHref} target="_blank" rel="noreferrer">הדפסה (PDF)</a>
          ) : (
            // מדפיס את מה שבמסך, גם אחרי שהוסיפו/הורידו/שינו תלמידים ועוד לא שמרו
            <form method="post" action="/daily/print" target="_blank">
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="teacher" value={t.id} />
              <input type="hidden" name="rows" value={JSON.stringify(strip(rows))} />
              <input type="hidden" name="draft" value={dirty ? '1' : '0'} />
              <button className="btn btn-xs" title={dirty ? 'כולל שינויים שעוד לא נשמרו' : undefined}>הדפסה (PDF)</button>
            </form>
          )}
        </div>
      </div>

      {work.map((w) => (
        <div key={w.who} className="day-work no-print">
          {w.who !== t.id && <span>{subName(w.who)} (מילוי מקום):</span>}
          {w.from ? <span>{w.who === t.id && 'עבד/ה '}מ-<strong>{w.from}</strong> עד <strong>{w.to}</strong></span>
            : !w.total && <span>אין שעות עבודה ביום הזה</span>}
          {w.total > 0 && <span className="day-work-total">סה&quot;כ <strong>{hoursLabel(w.total)}</strong> שעות</span>}
          {(w.gapMinutes > 0 || w.extraMinutes > 0) && (
            <span className="muted">
              {[`שיעורים ${hoursLabel(w.lessonMinutes)}`, w.gapMinutes > 0 && `חור ${hoursLabel(w.gapMinutes)}`, w.extraMinutes > 0 && `תוספת ${hoursLabel(w.extraMinutes)}`]
                .filter(Boolean).join(' + ')}
            </span>
          )}
        </div>
      ))}

      {closed ? (
        <>
          <div className="table-wrap">
            <table className="day-table">
              <thead><tr><th>שעה</th><th>תלמיד/ה</th><th>כלי</th><th>לימד/ה</th><th>נוכחות</th><th>הערה</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={`att-${r.attendance}`}>
                    <td className="nowrap">{r.start_time ?? '—'}</td>
                    <td>{studentCell(r)}</td>
                    <td>{r.instrument_id ? instrumentName.get(r.instrument_id) : ''}</td>
                    <td>{r.substitute_id ? <span className="chip chip-sub">{subName(r.substitute_id)}</span> : <span className="muted">קבוע/ה</span>}</td>
                    <td>
                      {ATTENDANCE_LABELS[r.attendance]}
                      {!r.choir_id && <div className={`pay-mark${isPaid(r) ? ' on' : ''}`}>{isPaid(r) ? 'משולם למורה' : 'לא משולם למורה'}</div>}
                      {wantsMakeup(r) && (
                        <form action={requestMakeup} className="inline">
                          <input type="hidden" name="date" value={date} />
                          <input type="hidden" name="teacher_id" value={t.id} />
                          <button className="btn btn-xs btn-makeup" name="makeup_student" value={r.student_id} title="יקפוץ בסגירת יום כשיתפנה מקום אצל המורה">
                            🔁 רוצה השלמה
                          </button>
                        </form>
                      )}
                    </td>
                    <td>{r.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!locked && (
            <form action={reopenDay} className="form-foot">
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="teacher_id" value={t.id} />
              <ConfirmButton className="btn btn-xs btn-danger" message={`לבטל את סגירת היום של ${t.name}? השיעורים שנשמרו נשארים, והיום חוזר להיות פתוח לעריכה`}>
                ביטול סגירת יום
              </ConfirmButton>
            </form>
          )}
        </>
      ) : (
        <form action={saveDay}>
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="teacher_id" value={t.id} />
          <input type="hidden" name="rows" value={JSON.stringify(strip(rows))} />
          <label className="day-sub">
            מילוי מקום לכל היום
            <select
              value={mixedSubs ? 'mixed' : daySub ?? ''} disabled={rows.length === 0}
              onChange={(e) => {
                if (e.target.value === 'mixed') return;
                const sub = Number(e.target.value) || null;
                setRows((rs) => rs.map((r) => ({ ...r, substitute_id: sub })));
              }}
            >
              <option value="">אין, {t.name} מלמד/ת</option>
              {mixedSubs && <option value="mixed" disabled>שונה לפי שיעור</option>}
              {substitutes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          {waiting.length > 0 && (free.length > 0 ? (
            <div className="makeup-alert" role="alert">
              <div className="makeup-alert-head">
                <span className="makeup-bell" aria-hidden>🔔</span>
                <strong>התפנה מקום ב-{free.join(', ')}</strong>
                <span>· {waiting.length === 1 ? 'מחכה' : `מחכים ${waiting.length}`} להשלמת שיעור אצל {t.name}:</span>
              </div>
              <ul>
                {waiting.map((m) => {
                  const s = studentMap.get(m.studentId)!;
                  return (
                    <li key={m.id}>
                      <a href={`/students/${s.id}`} target="_blank" rel="noreferrer"><strong>{s.name}</strong></a>
                      {s.phone && <span className="nowrap" dir="ltr">{s.phone}</span>}
                      <span className="muted">{m.missedLabel ? `החסיר/ה ב${m.missedLabel}` : 'ממתין/ה להשלמה'}{m.notes && ` · ${m.notes}`}</span>
                      {free.map((time) => (
                        <button key={time} type="button" className="btn btn-xs btn-primary" onClick={() => add(s, time)}>
                          הוספה ל-{time}
                        </button>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="makeup-waiting">
              🔁 ממתינים להשלמה אצל {t.name}: {waiting.map((m) => studentMap.get(m.studentId)!.name).join(', ')}
              <span className="muted"> (יקפצו כאן כשיתפנה מקום)</span>
            </p>
          ))}
          <div className="table-wrap">
            <table className="day-table">
              <thead><tr><th>שעה</th><th>תלמיד/ה</th><th>כלי</th><th>לימד/ה</th><th>נוכחות</th><th>הערה</th><th /></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={7} className="muted">אין שיעורים. אפשר להוסיף תלמיד/ה למטה</td></tr>}
                {rows.map((r) => [
                  <tr key={r.key} className={`att-${r.attendance}`}>
                    <td>
                      <select
                        aria-label="שעה" value={r.start_time ?? ''}
                        onChange={(e) => update(r.key, { start_time: e.target.value || null })}
                      >
                        <option value="">—</option>
                        {(r.start_time && !TIME_OPTIONS.includes(r.start_time) ? [r.start_time, ...TIME_OPTIONS] : TIME_OPTIONS)
                          .map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </td>
                    <td>{studentCell(r)}</td>
                    <td>
                      {r.choir_id ? (r.instrument_id ? instrumentName.get(r.instrument_id) : 'מקהלה') : <select
                        aria-label="כלי" value={r.instrument_id ?? ''}
                        onChange={(e) => update(r.key, { instrument_id: Number(e.target.value) || null })}
                      >
                        <option value="">—</option>
                        {instruments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                      </select>}
                    </td>
                    <td>
                      <select
                        aria-label="מי לימד/ה" value={r.substitute_id ?? ''}
                        className={r.substitute_id ? 'sub-on' : ''}
                        onChange={(e) => update(r.key, { substitute_id: Number(e.target.value) || null })}
                      >
                        <option value="">קבוע/ה</option>
                        {substitutes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <div className="att-seg" role="group" aria-label="נוכחות">
                        {/* מקהלה: אין "ביטלה מראש" (מי שלא הגיעה לא מחויבת בכל מקרה) */}
                        {(r.choir_id ? CHOIR_ATTENDANCES : ATTENDANCES).map((a) => (
                          <button
                            key={a} type="button" className={r.attendance === a ? `on att-btn-${a}` : ''}
                            aria-pressed={r.attendance === a} onClick={() => update(r.key, { attendance: a })}
                          >
                            {ATTENDANCE_LABELS[a]}
                          </button>
                        ))}
                      </div>
                      {!r.choir_id && <label className={`pay-check${r.teacher_paid !== null ? ' manual' : ''}`} title="האם המורה מקבל/ת שכר על השיעור הזה. נקבע לפי הכלל, ואפשר לשנות">
                        <input type="checkbox" checked={isPaid(r)} onChange={(e) => setPaid(r, e.target.checked)} />
                        משולם למורה{r.teacher_paid !== null && ' (ידני)'}
                      </label>}
                      {wantsMakeup(r) && (
                        <button
                          className="btn btn-xs btn-makeup" formAction={requestMakeup} name="makeup_student" value={r.student_id}
                          title="יקפוץ בסגירת יום כשיתפנה מקום אצל המורה. השינויים בכרטיס נשמרים יחד עם הסימון"
                        >
                          🔁 רוצה השלמה
                        </button>
                      )}
                    </td>
                    <td>
                      <input
                        aria-label="הערה" value={r.notes} placeholder="הערה"
                        onChange={(e) => update(r.key, { notes: e.target.value })}
                      />
                    </td>
                    <td className="nowrap">
                      {canMove && !r.choir_id && (
                        <button
                          type="button" className={`btn btn-xs btn-ghost${moving === r.key ? ' on' : ''}`}
                          title="העברה חד-פעמית ליום אחר, לשעה אחרת או למורה אחר/ת" aria-expanded={moving === r.key}
                          onClick={() => setMoving(moving === r.key ? null : r.key)}
                        >
                          ⇄
                        </button>
                      )}
                      <button
                        type="button" className="btn btn-xs btn-ghost" title="הסרה מהיום הזה בלבד"
                        onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>,
                  moving === r.key && (
                    <tr key={`move-${r.key}`} className="day-move">
                      <td colSpan={7}>
                        <strong>העברה חד-פעמית של {studentMap.get(r.student_id)?.name}</strong>
                        <span className="muted"> (מערכת השעות הקבועה לא משתנה)</span>
                        <div className="day-move-fields">
                          <input type="hidden" name="move_student" value={r.student_id} />
                          <label>ליום
                            <input type="date" name="to_date" defaultValue={date} />
                          </label>
                          <label>בשעה
                            <select name="to_time" defaultValue={r.start_time ?? ''}>
                              <option value="">—</option>
                              {(r.start_time && !TIME_OPTIONS.includes(r.start_time) ? [r.start_time, ...TIME_OPTIONS] : TIME_OPTIONS)
                                .map((x) => <option key={x} value={x}>{x}</option>)}
                            </select>
                          </label>
                          <label>אצל
                            <select name="to_teacher" defaultValue={t.id}>
                              {allTeachers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                          </label>
                          <button className="btn btn-xs btn-primary" formAction={moveStudent}>העברה</button>
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setMoving(null)}>ביטול</button>
                        </div>
                        {dirty && <p className="muted">השינויים שעשית בכרטיס הזה יישמרו יחד עם ההעברה</p>}
                      </td>
                    </tr>
                  ),
                ])}
              </tbody>
            </table>
          </div>

          <div className="day-add">
            <input
              type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="הוספת תלמיד/ה ליום הזה: חיפוש לפי שם" aria-label="חיפוש תלמיד/ה"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (matches[0]) add(matches[0]); } }}
            />
            {matches.length > 0 && (
              <ul className="day-matches">
                {matches.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => add(s)}>
                      {s.name}{!s.active && <span className="muted"> · לא פעיל/ה</span>}
                      {s.phone && <span className="muted" dir="ltr"> {s.phone}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {q.length >= 2 && matches.length === 0 && <p className="muted">לא נמצאו תלמידים</p>}
          </div>

          {noTrack.length > 0 && <TrackFix ids={noTrack} studentMap={studentMap} />}

          <div className="form-foot">
            {dirty && <span className="muted">יש שינויים שלא נשמרו</span>}
            <button className="btn" name="close" value="0">שמירה</button>
            <button
              className="btn btn-primary" name="close" value="1" disabled={future || noTrack.length > 0}
              title={future ? 'אפשר לסגור את היום רק כשהוא מגיע (סגירה מחייבת את התלמידים)'
                : noTrack.length ? 'קודם צריך לעדכן מסלול תשלום לתלמידים שמסומנים למעלה' : undefined}
            >
              סגירת יום ✓
            </button>
          </div>
        </form>
      )}

      {t.movedOut.length > 0 && (
        <div className="day-moved-out">
          <strong>הועברו מהיום הזה (חד-פעמי):</strong>
          <ul>
            {t.movedOut.map((m) => (
              <li key={`${m.studentId}:${m.date}`}>
                {studentMap.get(m.studentId)?.name} ←{' '}
                <a href={`/daily?date=${m.date}#t${m.teacherId}`}>{m.label}{m.time && ` ${m.time}`}{m.teacher && ` אצל ${m.teacher}`}</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="day-extras">
          <div className="day-extras-head">
            <strong>חור באמצע היום</strong>
            {gapMinutes(gaps) > 0 && <span className="chip chip-sub">+{gapMinutes(gaps)} דק&apos; למורה</span>}
            <span className="muted">נכנס לשכר אוטומטית, עד {GAP_MAX_MINUTES} דק&apos;</span>
          </div>
          <ul className="day-extras-list">
            {gaps.map((g) => (
              <li key={`${g.who}:${g.start}`}>
                <form action={setTeacherGap} className="inline">
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="teacher_id" value={t.id} />
                  <input type="hidden" name="gap_teacher" value={g.who} />
                  <input type="hidden" name="start_time" value={g.start} />
                  <input type="hidden" name="paid" value={g.paid ? '0' : '1'} />
                  {g.start}-{fmt(toMin(g.start) + g.minutes)}{g.who !== t.id && ` · ${subName(g.who)}`}{' '}
                  <span className={`pay-mark${g.paid ? ' on' : ''}`}>{g.paid ? 'משולם למורה' : 'לא משולם למורה'}{g.manual && ' (ידני)'}</span>
                  {!locked && !missingGaps && <button className="btn btn-xs">{g.paid ? 'לא לשלם' : 'לשלם'}</button>}
                </form>
              </li>
            ))}
          </ul>
          {!locked && missingGaps && <p className="muted">כדי לבטל תשלום על חור צריך להריץ את 0072_teacher_gaps.sql ב-Supabase</p>}
        </div>
      )}

      <DayExtras date={date} teacher={t} locked={locked} />
    </section>
  );
}

/** בחירת מסלול תשלום (ברירת המחדל: פרטי) לתלמידים שאין להם, מתוך הכרטיס. בתוך הטופס של היום */
function TrackFix({ ids, studentMap }: { ids: number[]; studentMap: Map<number, DayStudent> }) {
  return (
    <div className="day-tracks" role="alert">
      <strong>אין מסלול תשלום, ולכן אי אפשר לסגור את היום:</strong>
      <ul>
        {ids.map((id) => (
          <li key={id}>
            <a href={`/students/${id}`} target="_blank" rel="noreferrer">{studentMap.get(id)?.name}</a>
            <select name={`track_${id}`} defaultValue="private" aria-label="מסלול תשלום">
              {PAYMENT_TRACKS.filter((x) => x !== 'unknown').map((x) => <option key={x} value={x}>{PAYMENT_TRACK_LABELS[x]}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <button className="btn btn-xs btn-primary" formAction={setDayTracks}>עדכון מסלול תשלום</button>
      <span className="muted"> השינויים בשורות לא הולכים לאיבוד</span>
    </div>
  );
}

const QUICK_MINUTES = [10, 15, 30, 45, 60];

/** תוספת זמן למורה כבר בסגירת היום (נכנסת לשכר של החודש) */
function DayExtras({ date, teacher: t, locked }: { date: string; teacher: DayTeacher; locked: boolean }) {
  if (locked && !t.extras.length) return null;
  const total = t.extras.reduce((n, e) => n + e.minutes, 0);
  return (
    <div className="day-extras">
      <div className="day-extras-head">
        <strong>תוספת זמן למורה</strong>
        {total > 0 && <span className="chip chip-sub">סה&quot;כ +{total} דק&apos;</span>}
        {!locked && <span className="muted">נכנס לשכר. לשיעור שהתלמיד/ה לא הגיע/ה אליו אפשר גם לסמן &quot;משולם למורה&quot; בשורה</span>}
      </div>
      {t.extras.length > 0 && (
        <ul className="day-extras-list">
          {t.extras.map((e) => (
            <li key={e.id}>
              <form action={deleteDayExtra} className="inline">
                <input type="hidden" name="date" value={date} />
                <input type="hidden" name="teacher_id" value={t.id} />
                <input type="hidden" name="id" value={e.id} />
                +{e.minutes} דק&apos;{e.reason && <span className="muted"> · {e.reason}</span>}
                {!locked && <button className="btn btn-xs btn-ghost" title="מחיקת התוספת">✕</button>}
              </form>
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <form action={addDayExtra} className="day-extras-add">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="teacher_id" value={t.id} />
          <input name="reason" placeholder="סיבה (לא חובה)" aria-label="סיבה" maxLength={200} />
          <input type="number" name="custom" min={1} max={600} placeholder="דקות" aria-label="כמה דקות" />
          <button className="btn btn-xs">הוספה</button>
          <span className="muted">או:</span>
          {QUICK_MINUTES.map((m) => (
            <button key={m} className="btn btn-xs" name="minutes" value={m}>+{m === 60 ? 'שעה' : `${m} דק'`}</button>
          ))}
        </form>
      )}
    </div>
  );
}
