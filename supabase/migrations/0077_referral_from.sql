-- תאריך תחילת ההפניה של התלמיד/ה. באישור קבלה ידני, "החל מתאריך" מתחיל ממנו
-- (ואחרי שכבר הופק אישור - מהיום שאחרי הטיפול האחרון שהיה באישור).
-- להרצה אחרי 0076. אפשר להריץ שוב בלי נזק.

alter table students add column if not exists referral_from date;

notify pgrst, 'reload schema';
