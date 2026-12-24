'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { InactiveReasonFields } from '@/components/InactiveReasonFields';
import { removeLessonAndDeactivate } from '@/lib/actions/assignments';

/**
 * מחיקת שיעור וסימון התלמיד/ה כלא פעיל/ה, עם הסיבה.
 * others: שאר השיבוצים של התלמיד/ה (שיעורים ומקהלות), שאפשר למחוק יחד.
 * back: לאן עוברים אחרי השמירה. onDone: במקום מעבר עמוד (לוח הגרירה)
 */
export function DeactivateButton({ lessonId, student, others, back, onDone, className = 'btn btn-xs btn-danger' }: {
  lessonId: number; student: string; others: string[]; back?: string; onDone?: (message: string) => void; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, startTransition] = useTransition();

  const submit = (fd: FormData) => startTransition(async () => {
    setError('');
    const res = await removeLessonAndDeactivate(lessonId, {
      reason: String(fd.get('inactive_reason') ?? ''), note: String(fd.get('inactive_note') ?? ''), others: fd.get('others') === 'on',
    });
    if (!res.ok) { setError(res.error); return; }
    dialog.current?.close();
    if (onDone) { onDone(res.message); return; }
    const u = new URL(back ?? '/tracking', window.location.origin);
    u.searchParams.delete('error');
    u.searchParams.set('ok', res.message);
    router.push(u.pathname + u.search);
    router.refresh();
  });

  return (
    <>
      <button type="button" className={className} onClick={() => { setError(''); dialog.current?.showModal(); }}>
        מחיקה + לא פעיל/ה
      </button>
      <dialog
        ref={dialog} className="receipt-dialog deactivate-dialog" aria-label="מחיקת שיעור וסימון כלא פעיל/ה"
        onClick={(e) => { e.stopPropagation(); if (e.target === dialog.current) dialog.current.close(); }}
      >
        <form onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
          <h3>{student}: מחיקת השיעור וסימון כלא פעיל/ה</h3>
          <InactiveReasonFields required />
          {others.length > 0 && (
            <div>
              <label className="check"><input type="checkbox" name="others" defaultChecked /> למחוק גם את שאר השיבוצים:</label>
              <ul className="muted">{others.map((o, i) => <li key={i}>{o}</li>)}</ul>
            </div>
          )}
          <p className="muted">השיעורים שכבר היו, החיובים והתשלומים נשארים בכרטיס.</p>
          {error && <div className="flash flash-error" role="alert">{error}</div>}
          <div className="modal-options">
            <button className="btn btn-primary" disabled={busy}>{busy ? 'שומר...' : 'שמירה'}</button>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>ביטול</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
