-- למה תלמיד/ה הפסיק/ה: סיבה מרשימה (הקודים ב-lib/constants.ts), פירוט חופשי, ומתי סומן/ה כלא פעיל/ה.
-- נשמר כשמוחקים שיעור ומסמנים "לא פעיל/ה", או כשמשנים את הסטטוס בכרטיס.
-- להרצה אחרי 0075. אפשר להריץ שוב בלי נזק.

alter table students add column if not exists inactive_reason text not null default '';
alter table students add column if not exists inactive_note text not null default '';
alter table students add column if not exists inactive_on date;

notify pgrst, 'reload schema';
