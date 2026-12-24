import Link from 'next/link';
import { ASSIGNEE_LABELS, TASK_TYPE_ICONS, TASK_TYPE_LABELS } from '@/lib/constants';
import { byPriority, dueLabel, isHot, taskDate, typeOf } from '@/lib/tasks';
import type { Task } from '@/lib/types';

/** הצבע של התיבה: כתום = אין דחופות, אדום בהיר = מעט דחופות, אדום = הרבה דחופות או באיחור */
export function hotLevel(hot: Task[], today: string): 'ok' | 'some' | 'many' {
  const late = hot.filter((t) => { const d = taskDate(t); return d != null && d < today; }).length;
  return hot.length === 0 ? 'ok' : hot.length <= 3 && late <= 1 ? 'some' : 'many';
}

/**
 * תיבת המשימות במסך הראשי: סגורה, ורק כתוב "משימות". לחיצה פותחת את כל המשימות הפתוחות לפי סדר העדיפות.
 * אדום: יש דחופות (באיחור, היום, עד יומיים, או מסומנות דחוף). כתום: אין דחופות
 */
export function HotTasks({ tasks, today }: { tasks: Task[]; today: string }) {
  const sorted = [...tasks].sort(byPriority(today));
  const hot = sorted.filter((t) => isHot(t, today));
  const level = hotLevel(hot, today);
  return (
    <details className={`card hot-tasks hot-tasks-${level}`} aria-label="משימות">
      <summary className="hot-summary">
        <span className="hot-summary-title">משימות</span>
        {hot.length > 0
          ? <span className="hot-count hot-count-urgent">{hot.length} דחופות</span>
          : <span className="hot-count">אין דחופות</span>}
        <span className="muted">{tasks.length} פתוחות</span>
        <span className="hot-arrow" aria-hidden>▾</span>
      </summary>
      {sorted.length === 0 ? <p className="muted">אין משימות פתוחות</p> : (
        <ul className="hot-list">
          {sorted.map((t) => {
            const due = dueLabel(taskDate(t), today);
            const type = typeOf(t);
            return (
              <li key={t.id} className={`hot-item ${due?.cls ?? ''}`}>
                <span className="hot-icon" title={TASK_TYPE_LABELS[type]}>{TASK_TYPE_ICONS[type]}</span>
                <Link href={`/tasks/${t.id}`} className="hot-title">{t.title}</Link>
                {t.urgency === 'high' && <span className="inquiry-urgency-tag urgency-high">דחוף</span>}
                <span className={`badge task-who-${t.assignee}`}>{ASSIGNEE_LABELS[t.assignee]}</span>
                {due && <span className={`task-due ${due.cls}`}>{due.text}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <Link href="/tasks" className="btn btn-xs">ללוח המשימות</Link>
    </details>
  );
}
