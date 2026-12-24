-- לאומית: כמה הקופה משלמת לנו על כל התחייבות (135 ₪). נספר בהכנסות והוצאות ובשעון ההגשה של לאומית.
-- עד שמריצים, המערכת מחשבת לפי 135 ₪, אבל אי אפשר לשמור את המחירון.
-- להרצה אחרי 0074. אפשר להריץ שוב בלי נזק.

alter table billing_settings add column if not exists price_leumit_fund numeric not null default 135;

notify pgrst, 'reload schema';
