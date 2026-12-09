-- כללית: קיבלנו אישור מהקופה. מסלול תשלום חדש clalit: על כל שיעור ההורים משלמים 45 ₪ (מראש לחודש, כמו פרטי),
-- ובנוסף מביאים התחייבות, שמעבירים לכללית. הקופה משלמת 90 ₪ על כל שיעור.
-- זה המסלול שנקבע אוטומטית לחברי כללית חדשים (כשהמסלול עוד "לא ידוע"). תלמידים קיימים לא משתנים.
-- להרצה אחרי 0069. אפשר להריץ שוב בלי נזק.

alter table students drop constraint if exists students_payment_track_check;
alter table students add constraint students_payment_track_check
  check (payment_track in ('private', 'maccabi_full', 'maccabi_split', 'clalit', 'fund_deposit', 'fund_commitment', 'trial', 'unknown'));

alter table billing_settings add column if not exists price_clalit numeric not null default 45;
alter table billing_settings add column if not exists price_clalit_fund numeric not null default 90;

notify pgrst, 'reload schema';
