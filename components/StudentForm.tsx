'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { saveStudent } from '@/lib/actions/people';
import { studentErrors, type FieldError } from '@/lib/studentRequired';

/**
 * טופס התלמיד/ה. לפני השליחה בודקים בדפדפן: אם חסר שדה חובה או שערך לא תקין, לא שולחים,
 * מסמנים כל שדה כזה באדום ומציגים רשימה ליד כפתור השמירה. מה שמולא נשאר.
 * גם שגיאה מהשרת לא מוחקת: היא חוזרת כטקסט, והשמירה נקראת מ-onSubmit ולא מ-action (ש-React מאפס אחריו את הטופס).
 * hasPhone: כבר שמור איש קשר עם טלפון תקין
 */
export function StudentForm({ hasPhone, children }: { hasPhone: boolean; children: React.ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [serverError, setServerError] = useState('');
  const [saving, startTransition] = useTransition();

  // data-field: שדה שמייצג ערך של שדה אחר (גיל -> תאריך לידה)
  const input = (field: string) => form.current!.querySelector<HTMLElement>(`[data-field="${field}"], [name="${field}"]`);

  const check = (): FieldError[] => {
    const f = form.current!;
    const fd = new FormData(f);
    const found = studentErrors((k) => String(fd.get(k) ?? ''), hasPhone);
    // שאר הבדיקות של הדפדפן (מייל, שלוש ספרות, פירוט סיבה...)
    for (const el of Array.from(f.elements) as HTMLInputElement[]) {
      if (!el.willValidate || el.validity.valid) continue;
      const field = el.name || el.dataset.field || '';
      if (!field || found.some((e) => e.field === field)) continue;
      const label = el.closest('label')?.firstChild?.textContent?.replace('*', '').trim() || field;
      found.push({ field, label, message: el.title || el.validationMessage });
    }
    return found;
  };

  const mark = (found: FieldError[]) => {
    form.current!.querySelectorAll('[data-error]').forEach((l) => l.removeAttribute('data-error'));
    form.current!.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
    for (const e of found) {
      const el = input(e.field);
      el?.setAttribute('aria-invalid', 'true');
      el?.closest('label')?.setAttribute('data-error', e.message);
    }
    setErrors(found);
  };

  const goTo = (field: string) => {
    const el = input(field);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };

  const latest = useRef({ check, mark, goTo });
  latest.current = { check, mark, goTo };

  // בשלב ה-capture: לפני השאלה על שינוי מסלול התשלום (PaymentTrackField), שמאזינה גם היא לשליחה
  useEffect(() => {
    const f = form.current!;
    const onSubmit = (e: SubmitEvent) => {
      const found = latest.current.check();
      latest.current.mark(found);
      if (!found.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      latest.current.goTo(found[0].field);
    };
    f.addEventListener('submit', onSubmit, true);
    return () => f.removeEventListener('submit', onSubmit, true);
  }, []);

  // אחרי שסומנו שדות: הסימון יורד ברגע שממלאים. אחרי הרינדור, כי גיל ותאריך לידה מתעדכנים יחד
  const recheck = () => { if (errors.length) setTimeout(() => form.current && latest.current.mark(latest.current.check())); };

  return (
    <form
      ref={form} className="card student-form" noValidate onChange={recheck}
      onSubmit={(e) => {
        e.preventDefault();
        if (saving) return;
        const fd = new FormData(e.currentTarget);
        setServerError('');
        startTransition(async () => {
          const result = await saveStudent(fd);
          if (result?.error) setServerError(result.error);
        });
      }}
    >
      {children}
      {errors.length > 0 && (
        <div className="flash flash-error student-errors" role="alert">
          <strong>עוד לא נשמר. צריך להשלים:</strong>{' '}
          {errors.map((e) => (
            <button key={e.field} type="button" className="btn btn-xs" title={e.message} onClick={() => goTo(e.field)}>{e.label}</button>
          ))}
        </div>
      )}
      {serverError && !errors.length && (
        <div className="flash flash-error student-errors" role="alert"><strong>לא נשמר:</strong> {serverError}</div>
      )}
      <div className="form-foot"><button className="btn btn-primary" disabled={saving}>{saving ? 'שומר...' : 'שמירה'}</button></div>
    </form>
  );
}
