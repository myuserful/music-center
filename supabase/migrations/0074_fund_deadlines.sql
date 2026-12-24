-- מועדי הגשה לקופות: לכל קופה היום בחודש שעד אליו מגישים את החודש הקודם, וכמה ימים לפני להזכיר.
-- בכל חודש נוצרת לבד משימה עם דד ליין ("להגיש ללאומית את נובמבר עד 10.12"). במכבי: תזכורת להורים להגיש את הקבלות.
-- fund_deadline_runs שומרת איזה חודש כבר קיבל משימה, כדי שלא תיווצר פעמיים.
-- להרצה אחרי 0073. אפשר להריץ שוב בלי נזק.

create table if not exists fund_deadlines (
  fund text primary key check (fund in ('leumit', 'clalit', 'maccabi', 'meuhedet')),
  -- היום בחודש שאחרי החודש שמגישים עליו. null = עוד לא נקבע, ואין תזכורת
  deadline_day smallint check (deadline_day between 1 and 31),
  remind_days smallint not null default 7 check (remind_days between 0 and 28),
  assignee text not null default 'management' check (assignee in ('manager', 'manageress', 'management', 'secretary')),
  notes text not null default '',
  updated_at timestamptz not null default now()
);

insert into fund_deadlines (fund) values ('leumit'), ('clalit'), ('maccabi'), ('meuhedet')
  on conflict (fund) do nothing;

create table if not exists fund_deadline_runs (
  fund text not null references fund_deadlines(fund) on delete cascade,
  -- החודש שמגישים עליו (YYYY-MM-01)
  month date not null,
  task_id bigint references tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (fund, month)
);

alter table fund_deadlines enable row level security;
alter table fund_deadline_runs enable row level security;
drop policy if exists fund_deadlines_select on fund_deadlines;
drop policy if exists fund_deadlines_write on fund_deadlines;
drop policy if exists fund_deadline_runs_all on fund_deadline_runs;
create policy fund_deadlines_select on fund_deadlines for select to authenticated using (true);
create policy fund_deadlines_write on fund_deadlines for update to authenticated using (is_admin()) with check (is_admin());
create policy fund_deadline_runs_all on fund_deadline_runs for all to authenticated
  using (is_admin() or can('tasks')) with check (is_admin() or can('tasks'));

notify pgrst, 'reload schema';
