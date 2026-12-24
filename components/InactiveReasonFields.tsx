'use client';

import { useState } from 'react';
import { INACTIVE_REASON_LABELS, type InactiveReason } from '@/lib/constants';

/** למה התלמיד/ה הפסיק/ה: בחירה מרשימה ופירוט. ב"סיבה אחרת" חייבים לפרט */
export function InactiveReasonFields({ reason = '', note = '', required = false }: { reason?: string; note?: string; required?: boolean }) {
  const [current, setCurrent] = useState(reason);
  return (
    <>
      <label>
        למה הפסיק/ה?
        <select name="inactive_reason" value={current} onChange={(e) => setCurrent(e.target.value)} required={required}>
          <option value="">בחירת סיבה...</option>
          {(Object.keys(INACTIVE_REASON_LABELS) as InactiveReason[]).map((r) => <option key={r} value={r}>{INACTIVE_REASON_LABELS[r]}</option>)}
        </select>
      </label>
      <label className="wide">
        {current === 'other' ? 'מה הסיבה?' : 'פירוט (לא חובה)'}
        <input name="inactive_note" defaultValue={note} required={current === 'other'} />
      </label>
    </>
  );
}
