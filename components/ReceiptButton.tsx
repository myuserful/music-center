'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { offName, shortDate, weekdayDates } from '@/lib/activityDays';
import { isoDate } from '@/lib/age';
import { BOARD_DAYS, DAYS, RECEIPT_FIELD_LABELS, type Gender, type ReceiptField } from '@/lib/constants';
import { certificateMissing, MAX_UPLOAD_BYTES, numbersFor, originalsFor, receiptMail, type NumberedReceipt, type OriginalReceipt } from '@/lib/receiptMail';

/**
 * כפתור "הפקת קבלה": אישור קבלה ב-PDF (לקופה, למשל מכבי).
 * לפי שיעורים שהתקיימו: התאריכים מהשיעורים שהתלמיד/ה הגיע/ה אליהם, והסכום = מחיר מכבי לשיעור × מספרם.
 * בשני המצבים בוחרים את התחום שייכתב: "הבעה ויצירה" או "אומנות".
 * ידני: סכום, ימי פעילות ומספר פעילויות. התאריכים מחושבים מהם, ואפשר להסיר ולהוסיף כל תאריך.
 * כל קבלה שנוצרת נשמרת (בדף "אישורי קבלה" ובכרטיס התלמיד/ה) כדי שאפשר יהיה להוריד אותה שוב.
 * ת"ז ומספר הקבלה המקורית הם חובה: בלי ת"ז מוצגת אזהרה ואי אפשר להפיק. המספר מוצע לפי הקבלות ששילמו את התאריכים.
 * יש מייל תקין בכרטיס: אפשר לשלוח את הקבלה במייל כבר בהפקה, עם נושא וגוף מוצעים שאפשר לערוך.
 * יש בכרטיס שם ות"ז על ההפניה: בוחרים על שם מי האישור.
 * למייל אפשר לצרף גם את הקבלות המקוריות, כמו שהן: קבלות SUMIT של התשלומים ששילמו את השיעורים (מסומנות מראש), וקבצים שמעלים
 */
export function ReceiptButton({ studentId, name, idNumber, referral, email, days, gender, attended, price, originals, numbers, start }: {
  studentId: number; name: string; idNumber: string;
  /** השם ות"ז שעל ההפניה. null = לא מולאו, והאישור על שם התלמיד/ה */
  referral: { name: string; idNumber: string } | null;
  /** המייל התקין של התלמיד/ה, ריק = אין שליחה במייל */
  email: string;
  days: number[]; gender: Gender | null;
  /** תאריכי השיעורים שהתלמיד/ה הגיע/ה אליהם (ימים סגורים) */
  attended: string[]; price: number;
  /** הקבלות המקוריות מ-SUMIT שאפשר לצרף למייל */
  originals: OriginalReceipt[];
  /** מספרי הקבלות המקוריות והתאריכים ששילמו, להצעת מספר הקבלה */
  numbers: NumberedReceipt[];
  /** מאיזה תאריך מתחילים באישור ידני, ולמה (תחילת ההפניה, או אחרי הטיפול האחרון שכבר היה באישור) */
  start: { date: string; reason: string };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const today = isoDate(new Date());
  const [mode, setMode] = useState<'lessons' | 'manual'>(attended.length ? 'lessons' : 'manual');
  const [picked, setPicked] = useState<number[]>(days.filter((d) => BOARD_DAYS.includes(d)));
  const [count, setCount] = useState('');
  const [from, setFrom] = useState(start.date);
  const [skipOff, setSkipOff] = useState(true);
  // התאריכים שיודפסו: מחושבים מחדש כשמשנים ימים/מספר/התחלה, ואפשר לערוך אותם ביד
  const [dates, setDates] = useState<string[]>([]);
  const [extra, setExtra] = useState('');
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const [field, setField] = useState<ReceiptField>('expression');
  const [onReferral, setOnReferral] = useState(false);
  const [send, setSend] = useState(false);
  // null = הנוסח המוצע (מתעדכן לפי התאריכים), אחרי עריכה - מה שנכתב
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  // null = הקבלות ששילמו את התאריכים שבאישור, אחרי שינוי ביד - מה שסומן
  const [origPicked, setOrigPicked] = useState<number[] | null>(null);
  // null = המספרים של הקבלות ששילמו את התאריכים שבאישור, אחרי עריכה - מה שנכתב
  const [number, setNumber] = useState<string | null>(null);
  const [uploadBytes, setUploadBytes] = useState(0);
  const router = useRouter();

  const lessonDates = attended.filter((d) => d >= range.from && d <= range.to);
  const certDates = mode === 'lessons' ? lessonDates : dates;
  const orig = origPicked ?? originalsFor(originals, certDates);
  const numberValue = number ?? numbersFor(numbers, certDates);
  const holderId = onReferral && referral ? referral.idNumber : idNumber;
  const noId = !holderId.trim();
  const tooBig = uploadBytes > MAX_UPLOAD_BYTES;
  const suggested = receiptMail({
    name: onReferral && referral ? referral.name : name, dates: certDates, field, originals: orig.length > 0 || uploadBytes > 0,
  });

  const mailFields = email && (
    <fieldset className="receipt-mail">
      <label className="check">
        <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> לשלוח את הקבלה במייל ל-<span dir="ltr">{email}</span>
      </label>
      {send && (
        <>
          <input type="hidden" name="send_email" value="1" />
          <label>נושא<input name="subject" required value={subject ?? suggested.subject} onChange={(e) => setSubject(e.target.value)} /></label>
          <label>תוכן המייל<textarea name="body" required rows={9} value={body ?? suggested.body} onChange={(e) => setBody(e.target.value)} /></label>
          {(subject !== null || body !== null) && (
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setSubject(null); setBody(null); }}>חזרה לנוסח המוצע</button>
          )}
          <div className="receipt-originals">
            <strong>צירוף הקבלות המקוריות</strong>
            {originals.length === 0 && <span className="muted">אין לתלמיד/ה קבלות מ-SUMIT במערכת. אפשר להעלות קובץ</span>}
            {originals.map((o) => (
              <label key={o.id} className="check">
                <input type="checkbox" name="orig" value={o.id} checked={orig.includes(o.id)}
                  onChange={(e) => setOrigPicked(e.target.checked ? [...orig, o.id] : orig.filter((x) => x !== o.id))} />
                {' '}קבלה {o.number} · {o.amount} ₪ · <span dir="ltr">{shortDate(o.issuedOn)}</span>
                {o.dates.length > 0 && <span className="muted"> · שיעורים {o.dates.map(shortDate).join(', ')}</span>}
              </label>
            ))}
            <label>
              קבלה שלא נמצאת כאן (PDF או תמונה, עד 3MB)
              <input type="file" name="orig_file" multiple accept="application/pdf,image/*"
                onChange={(e) => setUploadBytes([...(e.target.files ?? [])].reduce((n, f) => n + f.size, 0))} />
            </label>
            {tooBig && <p className="flash flash-error">הקבצים גדולים מדי: עד 3MB בסך הכול</p>}
            <span className="muted">הקבלות מצורפות כמו שהן, בלי שינוי</span>
          </div>
        </>
      )}
    </fieldset>
  );
  const numberField = (
    <label>
      מספר הקבלה המקורית (חובה)
      <input name="number" required pattern=".*\S.*" title="חובה למלא את מספר הקבלה המקורית" placeholder="למשל 21460"
        value={numberValue} onChange={(e) => setNumber(e.target.value)} />
    </label>
  );
  const goToId = () => {
    dialog.current?.close();
    const input = document.querySelector<HTMLInputElement>('input[name="id_number"]');
    input?.scrollIntoView({ block: 'center' });
    input?.focus();
  };
  const submitText = send ? 'יצירת קבלה ושליחה במייל' : 'יצירת קבלה (PDF)';

  const regenerate = (next: { picked?: number[]; count?: string; from?: string; skipOff?: boolean }) => {
    const v = { picked, count, from, skipOff, ...next };
    setPicked(v.picked); setCount(v.count); setFrom(v.from); setSkipOff(v.skipOff);
    setDates(weekdayDates(v.picked, v.from, Math.min(200, Math.floor(Number(v.count))), v.skipOff));
  };
  const toggle = (d: number) => regenerate({ picked: picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d].sort() });

  return (
    <>
      <button type="button" className="btn" onClick={() => dialog.current?.showModal()}>הפקת קבלה</button>
      <dialog ref={dialog} className="receipt-dialog" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <form className="receipt-form" action={`/students/${studentId}/receipt`} method="post" encType="multipart/form-data" target="_blank"
          onSubmit={() => { dialog.current?.close(); setTimeout(() => router.refresh(), send ? 5000 : 1500); }}>
          <div className="dash-head">
            <h2>הפקת אישור קבלה</h2>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => dialog.current?.close()}>סגירה</button>
          </div>

          <nav className="tabs">
            <button type="button" className={mode === 'lessons' ? 'active' : ''} onClick={() => setMode('lessons')}>לפי שיעורים שהתקיימו</button>
            <button type="button" className={mode === 'manual' ? 'active' : ''} onClick={() => setMode('manual')}>ידני (בחירת תאריכים)</button>
          </nav>
          <label className="receipt-field">
            מה ייכתב באישור
            <select name="field" value={field} onChange={(e) => setField(e.target.value as ReceiptField)}>
              {Object.entries(RECEIPT_FIELD_LABELS).map(([k, v]) => <option key={k} value={k}>טיפולים ב{v}</option>)}
            </select>
          </label>
          {referral && (
            <label className="receipt-field">
              על שם מי האישור
              <select name="on_referral" value={onReferral ? '1' : ''} onChange={(e) => setOnReferral(e.target.value === '1')}>
                <option value="">{name}{idNumber.trim() && `, ת"ז ${idNumber.trim()}`}</option>
                <option value="1">{referral.name}, ת&quot;ז {referral.idNumber} (מההפניה)</option>
              </select>
            </label>
          )}
          {noId && (
            <div className="flash flash-error" role="alert">
              ⚠ {certificateMissing(holderId, numberValue)}{referral && ', או לבחור למעלה להפיק על השם שבהפניה'}.{' '}
              <button type="button" className="btn btn-xs" onClick={goToId}>למילוי ת&quot;ז</button>
            </div>
          )}
          {!gender && <p className="muted">לא נבחר מין בכרטיס: הנוסח יהיה &quot;הילד/ה ... קיבל/ה&quot;</p>}

          {mode === 'lessons' ? (
            <>
              <input type="hidden" name="source" value="lessons" />
              <div className="form-grid">
                <label>מתאריך<input name="from" type="date" required value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
                <label>עד תאריך<input name="to" type="date" required value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
                <label>
                  סכום (₪)
                  <input name="amount" type="number" min="1" step="any" inputMode="decimal" placeholder={String(lessonDates.length * price)} />
                </label>
                {numberField}
                <label>תאריך הקבלה<input name="date" type="date" defaultValue={today} /></label>
              </div>
              {lessonDates.length === 0 ? (
                <p className="flash flash-error">אין שיעורים שהתלמיד/ה הגיע/ה אליהם בתאריכים האלה (רק ימים סגורים נספרים)</p>
              ) : (
                <div className="receipt-dates">
                  <span className="muted">{lessonDates.length} שיעורים × {price} ₪ = {lessonDates.length * price} ₪:</span>{' '}
                  {lessonDates.map((d) => <span key={d} className="chip" dir="ltr">{shortDate(d)}</span>)}
                </div>
              )}
              <p className="muted dash-sub">רק שיעורים שהתלמיד/ה הגיע/ה אליהם, מימים סגורים. אפשר לשנות את הסכום</p>
              {mailFields}
              <div className="form-foot">
                <button className="btn btn-primary" disabled={noId || lessonDates.length === 0 || (send && tooBig)}>{submitText}</button>
              </div>
            </>
          ) : (
            <>
              <div className="form-grid">
                <label>סכום (₪)<input name="amount" type="number" min="1" step="any" required inputMode="decimal" /></label>
                <label>
                  מספר פעילויות
                  <input type="number" min="1" max="200" value={count} onChange={(e) => regenerate({ count: e.target.value })} />
                </label>
                <fieldset className="receipt-days">
                  <legend>ימי פעילות</legend>
                  {BOARD_DAYS.map((d) => (
                    <label key={d} className="check">
                      <input type="checkbox" checked={picked.includes(d)} onChange={() => toggle(d)} /> {DAYS[d]}
                    </label>
                  ))}
                </fieldset>
                <label>
                  החל מתאריך
                  <input type="date" value={from} onChange={(e) => regenerate({ from: e.target.value })} />
                  {from === start.date && <span className="muted">{start.reason}</span>}
                </label>
                {numberField}
                <label>תאריך הקבלה<input name="date" type="date" defaultValue={today} /></label>
                <label className="check">
                  <input type="checkbox" checked={skipOff} onChange={(e) => regenerate({ skipOff: e.target.checked })} /> לדלג על חגים וחופשות
                </label>
              </div>

              <div className="receipt-dates">
                <span className="muted">{dates.length ? `${dates.length} תאריכים:` : 'אין תאריכים עדיין'}</span>{' '}
                {dates.map((d) => (
                  <span key={d} className="chip">
                    <input type="hidden" name="d" value={d} />
                    <span dir="ltr">{shortDate(d)}</span> {'אבגדהוש'[new Date(`${d}T12:00`).getDay()]}&apos;{offName(d) && ` (${offName(d)})`}
                    <button type="button" className="chip-x" aria-label={`הסרת ${shortDate(d)}`}
                      onClick={() => setDates(dates.filter((x) => x !== d))}>✕</button>
                  </span>
                ))}
              </div>
              <div className="row-form">
                <input type="date" value={extra} onChange={(e) => setExtra(e.target.value)} aria-label="תאריך להוספה" />
                <button type="button" className="btn btn-xs" disabled={!extra || dates.includes(extra)}
                  onClick={() => { setDates([...dates, extra].sort()); setExtra(''); }}>+ הוספת תאריך</button>
              </div>
              <p className="muted dash-sub">
                התאריכים מחושבים לפי הימים ומספר הפעילויות, ואפשר להסיר או להוסיף כל תאריך (גם תאריך שעבר, יום חמישי או חג)
              </p>

              {mailFields}
              <div className="form-foot">
                <button className="btn btn-primary" disabled={noId || dates.length === 0 || (send && tooBig)}>{submitText}</button>
              </div>
            </>
          )}
        </form>
      </dialog>
    </>
  );
}
