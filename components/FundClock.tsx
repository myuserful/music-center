'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export type FundClockProps = {
  fund: string; name: string; color: string; href: string;
  /** סוף יום המועד, ISO עם אזור זמן. null = לא נקבע מועד */
  target: string | null;
  deadlineText: string; monthText: string;
  /** המשימה של החודש סומנה כהסתיימה */
  submitted: boolean;
  done: number; left: number; doneLabel: string; leftLabel: string;
  moneyText: string | null;
};

const C = 130; // מרכז
const R = 86; // הטבעת
const T = 109; // הטקסט שמסביב
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
/** עיגול, כדי שהשרת והדפדפן יחשבו בדיוק אותו מספר */
const r2 = (n: number) => Math.round(n * 100) / 100;

/** שעון ספירה לאחור עד המועד האחרון, וסביבו כמה הוגש וכמה נשאר */
export function FundClock(p: FundClockProps) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const ms = p.target && now != null ? Date.parse(p.target) - now : null;
  const late = ms != null && ms < 0;
  const abs = ms == null ? 0 : Math.abs(ms);
  const days = Math.floor(abs / DAY);
  const clock = `${pad(Math.floor((abs % DAY) / 3_600_000))}:${pad(Math.floor((abs % 3_600_000) / 60_000))}:${pad(Math.floor((abs % 60_000) / 1000))}`;
  const level = !p.target || p.submitted ? 'calm' : late || (ms != null && ms <= 2 * DAY) ? 'hot' : ms != null && ms <= 5 * DAY ? 'near' : 'calm';

  const total = p.done + p.left;
  const pct = total === 0 ? 1 : p.done / total;
  const circ = 2 * Math.PI * R;
  // מתקרב: הטבעת נשארת בצבע הקופה והספירה מאדימה. דחוף: הכול אדום
  const ring = level === 'hot' ? 'var(--danger)' : p.color;
  const id = `fc-${p.fund}`;

  return (
    <Link href={p.href} className={`fund-clock fund-clock-${level}${p.submitted ? ' fund-clock-submitted' : ''}${p.target ? '' : ' fund-clock-unset'}`}
      style={{ '--fc': p.color } as React.CSSProperties} aria-label={`${p.name}: ${p.target ? `עד ${p.deadlineText}` : 'לא נקבע מועד'}`}>
      <svg viewBox="0 0 260 260" className="fund-clock-svg" role="img">
        <defs>
          {/* קשת עליונה (משמאל לימין מלמעלה) ותחתונה (משמאל לימין מלמטה), כדי שהטקסט יהיה ישר בשתיהן */}
          <path id={`${id}-top`} d={`M ${C - T} ${C} A ${T} ${T} 0 0 1 ${C + T} ${C}`} />
          <path id={`${id}-bottom`} d={`M ${C - T - 8} ${C} A ${T + 8} ${T + 8} 0 0 0 ${C + T + 8} ${C}`} />
          <radialGradient id={`${id}-face`}>
            <stop offset="0%" stopColor="var(--card)" />
            <stop offset="100%" stopColor={ring} stopOpacity="0.10" />
          </radialGradient>
        </defs>

        <circle cx={C} cy={C} r={R + 20} fill={`url(#${id}-face)`} />
        {/* שנתות של שעון */}
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const long = i % 5 === 0;
          const r1 = R + 10;
          const rr = R + (long ? 17 : 13);
          return <line key={i} x1={r2(C + r1 * Math.sin(a))} y1={r2(C - r1 * Math.cos(a))} x2={r2(C + rr * Math.sin(a))} y2={r2(C - rr * Math.cos(a))}
            stroke={ring} strokeOpacity={long ? 0.55 : 0.25} strokeWidth={long ? 2 : 1} strokeLinecap="round" />;
        })}

        <circle cx={C} cy={C} r={R} fill="none" stroke={ring} strokeOpacity="0.14" strokeWidth="14"
          strokeDasharray={p.target ? undefined : '4 7'} />
        {p.target && (
          <circle cx={C} cy={C} r={R} fill="none" stroke={ring} strokeWidth="14" strokeLinecap="round"
            strokeDasharray={`${r2(circ * pct)} ${r2(circ)}`} transform={`rotate(-90 ${C} ${C})`} className="fund-clock-arc" />
        )}

        {/* מסביב: כמה הוגש (למעלה) וכמה נשאר (למטה) */}
        <text className="fund-clock-around" fill={ring}>
          <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">{`${p.doneLabel}: ${p.done}`}</textPath>
        </text>
        <text className="fund-clock-around" fill={p.left > 0 ? ring : 'var(--muted)'}>
          <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">{`${p.leftLabel}: ${p.left}`}</textPath>
        </text>

        {/* באמצע: הקופה והספירה לאחור */}
        <text x={C} y={C - 38} className="fund-clock-name" fill={p.color}>{p.name}</text>
        {!p.target ? (
          <>
            <text x={C} y={C + 4} className="fund-clock-unset-text">לא נקבע מועד</text>
            <text x={C} y={C + 28} className="fund-clock-sub">לחיצה להגדרה</text>
          </>
        ) : p.submitted ? (
          <>
            <text x={C} y={C + 10} className="fund-clock-check">✓ הוגש</text>
            <text x={C} y={C + 34} className="fund-clock-sub">{p.monthText}</text>
          </>
        ) : (
          <>
            <text x={C} y={C - 4} className="fund-clock-days" fill={level === 'calm' ? 'var(--ink)' : 'var(--danger)'}>
              {now == null ? '…' : late ? `באיחור ${days > 0 ? `${days} ימים` : ''}` : days === 0 ? 'היום!' : days === 1 ? 'יום אחד' : `${days} ימים`}
            </text>
            <text x={C} y={C + 24} className="fund-clock-time" fill={level === 'calm' ? 'var(--ink)' : 'var(--danger)'}>
              {now == null ? '--:--:--' : clock}
            </text>
            <text x={C} y={C + 46} className="fund-clock-sub">{`עד ${p.deadlineText} · ${p.monthText}`}</text>
          </>
        )}
      </svg>
      {p.moneyText && <div className="fund-clock-money">{p.moneyText}</div>}
    </Link>
  );
}
