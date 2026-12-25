import { describe, expect, it } from 'vitest';
import { studentErrors, validPhone } from './studentRequired';

const full: Record<string, string> = {
  first_name: 'דוד', last_name: 'כהן', gender: 'boy', birth_date: '2018-01-01', branch_id: '1', requested_instrument_id: '2', contact_phone: '050-1234567',
};
const fields = (over: Record<string, string>, hasPhone = false) =>
  studentErrors((f) => ({ ...full, ...over })[f] ?? '', hasPhone).map((e) => e.field);

describe('validPhone', () => {
  it('נייד, קווי, 07x, קידומת 972 וחו"ל', () => {
    for (const p of ['050-1234567', '0501234567', '03-5011502', '02 123 4567', '077-1234567', '+972-50-1234567', '972501234567', '+1 718 555 1234', '0017185551234']) {
      expect(validPhone(p), p).toBe(true);
    }
  });
  it('לא תקין', () => {
    for (const p of ['', '050-123456', '05012345678', '1234567', 'אמא', '17185551234', '+97250123']) expect(validPhone(p), p).toBe(false);
  });
});

describe('studentErrors', () => {
  it('הכול מלא', () => expect(fields({})).toEqual([]));
  it('מחזיר את כל החסרים יחד, לפי הסדר בטופס', () => {
    expect(fields({ last_name: ' ', gender: '', birth_date: '', branch_id: '', requested_instrument_id: '', contact_phone: '' }))
      .toEqual(['last_name', 'gender', 'birth_date', 'branch_id', 'requested_instrument_id', 'contact_phone']);
  });
  it('טלפון: מספיק אחד ששמור כבר, אבל מה שהוקלד חייב להיות תקין', () => {
    expect(fields({ contact_phone: '' }, true)).toEqual([]);
    expect(fields({ contact_phone: '123' }, true)).toEqual(['contact_phone']);
  });
  it('פרטי הפניה: שניהם או אף אחד', () => {
    expect(fields({ referral_name: 'דנה' })).toEqual(['referral_id_number']);
    expect(fields({ referral_id_number: '123' })).toEqual(['referral_name']);
  });
});
