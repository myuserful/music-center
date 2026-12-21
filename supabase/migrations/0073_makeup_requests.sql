-- שיעורים להשלמה: תלמיד/ה שלא הגיע/ה לשיעור (ביטל/ה, היה/תה חולה...) וביקש/ה להשלים אותו.
-- בסגירת יום, כשמתפנה מקום אצל אותו/ה מורה, הממתינים קופצים בכרטיס של המורה.
-- done_date מתמלא כשהשיעור הושלם (נשמר יום שהתלמיד/ה נוסף/ה אליו אצל המורה).
-- להרצה אחרי 0072. אפשר להריץ שוב בלי נזק.

create table if not exists makeup_requests (
  id          bigint generated always as identity primary key,
  student_id  bigint not null references students(id) on delete cascade,
  teacher_id  bigint not null references teachers(id) on delete cascade,
  -- איזה שיעור הוחסר (לא חובה)
  missed_date date,
  notes       text not null default '',
  -- מתי הושלם. null = עדיין ממתין/ה
  done_date   date,
  created_at  timestamptz not null default now()
);

create index if not exists makeup_requests_open on makeup_requests (teacher_id) where done_date is null;
create index if not exists makeup_requests_student on makeup_requests (student_id);

alter table makeup_requests enable row level security;
drop policy if exists makeup_all on makeup_requests;
create policy makeup_all on makeup_requests for all to authenticated
  using (can('daily') or can('students')) with check (can('daily') or can('students'));

notify pgrst, 'reload schema';
