-- שליחת המערכת למורים (סגירת יום): למי נשלח, מתי, ומה היה במייל. כדי לא לשלוח פעמיים בטעות,
-- וכדי לסמן מי צריך/ה מייל חדש כי המערכת השתנתה אחרי השליחה.
-- להריץ אחרי 0070. אפשר להריץ שוב בלי נזק.

create table if not exists schedule_mails (
  teacher_id  bigint not null references teachers(id) on delete cascade,
  lesson_date date not null,
  claim       uuid not null,          -- מזהה השליחה: תופסים אותו לפני השליחה
  claimed_at  timestamptz not null default now(),
  email       text not null,
  body        text not null,
  sent_at     timestamptz,            -- ריק: נכשל (error), או שלא ידוע אם הסתיים
  error       text not null default '',
  primary key (teacher_id, lesson_date)
);

alter table schedule_mails enable row level security;
drop policy if exists daily_all on schedule_mails;
create policy daily_all on schedule_mails for all to authenticated using (can('daily')) with check (can('daily'));

notify pgrst, 'reload schema';
