-- חור באמצע היום של מורה (זמן ריק בין שני שיעורים): משולם אוטומטית, לפי החישוב בקוד (teacherGaps).
-- כאן נשמר רק סימון ידני ששונה מהכלל: paid = false לא משלמים, true משלמים גם על חור ארוך.
-- שורה של חור שכבר לא קיים (התווסף שם תלמיד) פשוט לא משפיעה.
-- להרצה אחרי 0071. אפשר להריץ שוב בלי נזק.

create table if not exists teacher_gaps (
  teacher_id  bigint not null references teachers(id) on delete cascade,
  lesson_date date not null,
  start_time  time not null,
  paid        boolean not null,
  primary key (teacher_id, lesson_date, start_time)
);

alter table teacher_gaps enable row level security;
drop policy if exists gaps_all on teacher_gaps;
create policy gaps_all on teacher_gaps for all to authenticated
  using (can('daily') or can('payroll')) with check (can('daily') or can('payroll'));

notify pgrst, 'reload schema';
