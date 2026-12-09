-- מקהלה בסגירת יום: כל תלמידה במקהלה היא שורה ביום של המורה של המקהלה, עם choir_id.
-- מחייבים רק מי שהגיעה (לא הגיעה = לא מחויבת), לפי מסלול התשלום כמו שיעור, וכל מפגש רביעי חינם.
-- להרצה פעם אחת בלבד (אחרי 0068).

alter table day_lessons add column choir_id bigint references choirs(id) on delete set null;
create index day_lessons_choir on day_lessons (student_id, lesson_date) where choir_id is not null;

-- שמירת יום: גם המקהלה (מחליף את הגרסה מ-0052)
create or replace function save_day(p_teacher bigint, p_date date, p_rows jsonb, p_close boolean)
returns void language plpgsql security invoker as $$
begin
  if exists (select 1 from day_locks where lesson_date = p_date and unlocked_at is null) then
    raise exception 'היום הזה נסגר סופית ואי אפשר לשנות אותו' using errcode = 'P0001';
  end if;
  delete from day_lessons where teacher_id = p_teacher and lesson_date = p_date;
  insert into day_lessons
    (lesson_date, teacher_id, student_id, lesson_id, instrument_id, start_time, room_id, attendance, notes, substitute_id,
     teacher_paid, pair, moved_from, moved_from_teacher, choir_id)
  select p_date, p_teacher, (r->>'student_id')::bigint, nullif(r->>'lesson_id', '')::bigint,
         nullif(r->>'instrument_id', '')::bigint, nullif(r->>'start_time', '')::time,
         nullif(r->>'room_id', '')::bigint, coalesce(r->>'attendance', 'present'), coalesce(r->>'notes', ''),
         nullif(r->>'substitute_id', '')::bigint, (r->>'teacher_paid')::boolean, coalesce((r->>'pair')::boolean, false),
         nullif(r->>'moved_from', '')::date, nullif(r->>'moved_from_teacher', '')::bigint,
         nullif(r->>'choir_id', '')::bigint
  from jsonb_array_elements(p_rows) r;
  if p_close then
    insert into day_closures (teacher_id, lesson_date) values (p_teacher, p_date)
    on conflict (teacher_id, lesson_date) do update set closed_at = now();
  end if;
end $$;

notify pgrst, 'reload schema';
