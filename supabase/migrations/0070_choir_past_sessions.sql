-- השלמת מפגש מקהלה שעבר, בלי לפתוח את היום: נוגע רק בשורות של המקהלה הזו בתאריך הזה,
-- וגם ביום שנסגר סופית. המורה של המקהלה נרשם/ת כסגור/ה ביום (כדי שהמפגש יחויב).
-- p_rows ריק = המפגש לא התקיים (השורות של המקהלה ביום נמחקות).
-- להרצה פעם אחת בלבד (אחרי 0069).

create or replace function save_choir_session(p_choir bigint, p_date date, p_rows jsonb)
returns bigint language plpgsql security invoker as $$
declare
  c choirs%rowtype;
  instrument bigint;
begin
  select * into c from choirs where id = p_choir;
  if not found then
    raise exception 'המקהלה לא נמצאה' using errcode = 'P0001';
  end if;
  select id into instrument from instruments where name = 'מקהלה' limit 1;

  delete from day_lessons where choir_id = p_choir and lesson_date = p_date;
  insert into day_lessons (lesson_date, teacher_id, student_id, instrument_id, start_time, room_id, attendance, notes, choir_id)
  select p_date, c.teacher_id, (r->>'student_id')::bigint, instrument, c.start_time, c.room_id,
         coalesce(r->>'attendance', 'present'), '', p_choir
  from jsonb_array_elements(p_rows) r;

  if jsonb_array_length(p_rows) > 0 then
    insert into day_closures (teacher_id, lesson_date) values (c.teacher_id, p_date)
    on conflict (teacher_id, lesson_date) do nothing;
  end if;
  return c.teacher_id;
end $$;

notify pgrst, 'reload schema';
