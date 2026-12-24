import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { table: string; op: string; row?: Record<string, unknown>; where: Record<string, unknown> };
const state = vi.hoisted(() => ({ calls: [] as unknown[], lesson: null as unknown, updateError: null as unknown }));

// מסד מדומה: רושם כל שינוי, בלי לגעת בנתונים אמיתיים
vi.mock('./supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const c: Call = { table, op: 'select', where: {} };
      const result = () => {
        if (c.op === 'select') return { data: state.lesson, error: null };
        state.calls.push(c);
        return c.op === 'update' ? { data: state.updateError ? null : [{ id: 7 }], error: state.updateError } : { data: null, error: null };
      };
      const q = {
        select: () => q, eq: (k: string, v: unknown) => { c.where[k] = v; return q; },
        update: (row: Record<string, unknown>) => { c.op = 'update'; c.row = row; return q; },
        delete: () => { c.op = 'delete'; return q; },
        maybeSingle: async () => result(),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok),
      };
      return q;
    },
  }),
}));

vi.mock('./rules', () => ({}));
vi.mock('./roles', () => ({}));

const { removeLessonAndDeactivate } = await import('./actions/assignments');
const calls = () => (state.calls as Call[]).map((c) => [c.table, c.op, c.where]);

describe('מחיקת שיעור וסימון כלא פעיל/ה', () => {
  beforeEach(() => { state.calls = []; state.lesson = { student_id: 7 }; state.updateError = null; });

  it('שומר סטטוס, סיבה, פירוט ותאריך, ואז מוחק רק את השיעור הזה', async () => {
    const r = await removeLessonAndDeactivate(3, { reason: 'schedule', note: ' רק בערב ', others: false });
    expect(r.ok).toBe(true);
    expect(calls()).toEqual([['students', 'update', { id: 7 }], ['lessons', 'delete', { id: 3 }]]);
    expect((state.calls[0] as Call).row).toEqual({
      status: 'inactive', inactive_reason: 'schedule', inactive_note: 'רק בערב', inactive_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });
  it('עם "שאר השיבוצים": מוחק את כל השיעורים והמקהלות של התלמיד/ה בלבד', async () => {
    await removeLessonAndDeactivate(3, { reason: 'price', note: '', others: true });
    expect(calls()).toEqual([
      ['students', 'update', { id: 7 }], ['lessons', 'delete', { student_id: 7 }], ['choir_enrollments', 'delete', { student_id: 7 }],
    ]);
  });
  it('בלי סיבה, או "סיבה אחרת" בלי פירוט, או שיעור שכבר נמחק: לא נוגע בכלום', async () => {
    expect((await removeLessonAndDeactivate(3, { reason: '', note: '', others: true })).ok).toBe(false);
    expect((await removeLessonAndDeactivate(3, { reason: 'other', note: ' ', others: true })).ok).toBe(false);
    state.lesson = null;
    expect((await removeLessonAndDeactivate(3, { reason: 'price', note: '', others: true })).ok).toBe(false);
    expect(calls()).toEqual([]);
  });
  it('שמירת הסטטוס נכשלה (לפני 0076): שום שיעור לא נמחק', async () => {
    state.updateError = { code: 'PGRST204', message: 'x' };
    const r = await removeLessonAndDeactivate(3, { reason: 'price', note: '', others: true });
    expect(r).toEqual({ ok: false, error: expect.stringContaining('0076_inactive_reason.sql') });
    expect(calls().some((c) => c[1] === 'delete')).toBe(false);
  });
});
