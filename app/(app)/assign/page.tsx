import { AssignBoard, type BoardStudent, type BoardTeacher } from '@/components/AssignBoard';
import { one, PageHead, type SP } from '@/components/ui';
import { ageLabel } from '@/lib/age';
import { CHOIR_INSTRUMENT, STUDENT_STATUS_LABELS } from '@/lib/constants';
import { loadAll } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { toMin } from '@/lib/time';
import { fullName, isTimed, requestedInstrumentIds, type Lesson } from '@/lib/types';

export default async function AssignPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = await createClient();
  const all = await loadAll(db);
  const { maps } = all;
  const choirInstrumentId = all.instruments.find((i) => i.name === CHOIR_INSTRUMENT)?.id;

  const boardLesson = (l: Lesson) => {
    const s = maps.student.get(l.student_id);
    return {
      id: l.id, weekday: l.weekday ?? -1, start: l.start_time ? toMin(l.start_time) : -1, slot: l.home_slot,
      status: l.status, studentId: l.student_id, student: fullName(s),
      instrumentId: l.instrument_id, instrument: maps.instrument.get(l.instrument_id)?.name ?? '',
      age: s ? ageLabel(s.birth_date, s.birth_date_approx) : '',
      studentNotes: s?.notes ?? '', preferred: s?.preferred_times ?? '', lessonNotes: l.notes, pair: l.pair ?? false,
      // אנשי קשר עם טלפון (הראשי קודם - כך הם ממוינים ב-loadAll)
      contacts: all.contacts.filter((c) => c.student_id === l.student_id && c.phone)
        .map((c) => ({ name: c.name, relation: c.relation, phone: c.phone })),
    };
  };

  const teachers: BoardTeacher[] = all.teachers.filter((t) => t.active).map((t) => ({
    id: t.id,
    name: fullName(t),
    room: all.teacherRooms(t.id).join(' · '),
    branches: all.teacherBranchIds(t.id).map((b) => maps.branch.get(b)?.name ?? '').filter(Boolean),
    languages: t.languages,
    instruments: all.teacherInstrumentIds(t.id)
      .filter((i) => i !== choirInstrumentId)
      .map((i) => ({ id: i, name: maps.instrument.get(i)?.name ?? '' })),
    hours: all.hours.filter((h) => h.teacher_id === t.id)
      .map((h) => ({ id: h.id, weekday: h.weekday, start: toMin(h.start_time), end: toMin(h.end_time) })),
    lessons: all.lessons.filter((l) => l.teacher_id === t.id && isTimed(l)).map(boardLesson),
    home: all.lessons.filter((l) => l.teacher_id === t.id && l.at_home).map(boardLesson),
    choirs: all.choirs.filter((c) => c.teacher_id === t.id).map((c) => ({
      id: c.id, name: c.name, weekday: c.weekday, start: toMin(c.start_time), end: toMin(c.end_time),
      members: all.enrollments.filter((e) => e.choir_id === c.id)
        .map((e) => ({ id: e.student_id, name: fullName(maps.student.get(e.student_id)) })),
    })),
  }));

  const lessonCount = new Map<number, number>();
  for (const l of all.lessons) lessonCount.set(l.student_id, (lessonCount.get(l.student_id) ?? 0) + 1);
  const unassigned = new Set(all.unassigned.map((s) => s.id));

  const students: BoardStudent[] = all.students.filter((s) => s.status !== 'inactive').map((s) => ({
    id: s.id,
    name: fullName(s),
    age: ageLabel(s.birth_date, s.birth_date_approx),
    status: STUDENT_STATUS_LABELS[s.status],
    undecided: s.status === 'undecided',
    waiting: s.status === 'waiting',
    waitingReason: s.waiting_reason ?? '',
    instrumentIds: requestedInstrumentIds(s),
    instrument: requestedInstrumentIds(s).map((i) => maps.instrument.get(i)?.name ?? '').filter(Boolean).join(' · '),
    branchId: s.branch_id,
    branch: s.branch_id ? maps.branch.get(s.branch_id)?.name ?? '' : '',
    gender: s.gender,
    language: s.language,
    preferred: s.preferred_times,
    notes: s.notes,
    lessons: lessonCount.get(s.id) ?? 0,
    unassigned: unassigned.has(s.id),
  }));

  const selected = one(sp.t).split(',').map(Number).filter((id) => teachers.some((t) => t.id === id));

  return (
    <>
      <PageHead title="שיבוץ בגרירה" sub="גוררים תלמיד/ה למשבצת פנויה אצל מורה. כל שיעור חצי שעה ונשמר כ&quot;ממתין לאישור הורים&quot; - מאשרים בלחיצה על ✓ בשיעור. תלמידות שלומדות בבית המורה גוררים לשורת 🏠 בתחתית הלוח של המורה." />
      <AssignBoard teachers={teachers} students={students} initialSelected={selected} />
    </>
  );
}
