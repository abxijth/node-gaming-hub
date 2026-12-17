import { describe, expect, it } from 'vitest';
import {
  bookingDetailsSchema,
  contactSchema,
  enquirySchema,
  eventRegistrationSchema,
  phoneField,
} from './validation';

describe('validation schemas', () => {
  it('normalises Indian mobile numbers and rejects invalid input', () => {
    expect(phoneField.parse('+91 98765 43210')).toBe('9876543210');
    expect(phoneField.parse('09876543210')).toBe('9876543210');
    expect(phoneField.safeParse('12345').success).toBe(false);
    expect(phoneField.safeParse('5876543210').success).toBe(false);
  });

  it('validates booking details with optional email and notes', () => {
    const parsed = bookingDetailsSchema.safeParse({
      name: 'Asha Rao',
      phone: '9876543210',
      email: '',
      payment_method: 'pay_at_venue',
      membership_code: '',
      customer_notes: '',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.phone).toBe('9876543210');
      expect(parsed.data.name).toBe('Asha Rao');
    }
    expect(
      bookingDetailsSchema.safeParse({ name: 'A', phone: '9876543210', payment_method: 'pay_at_venue' }).success,
    ).toBe(false);
    expect(
      bookingDetailsSchema.safeParse({ name: 'Asha Rao', phone: '9876543210', payment_method: 'cash' }).success,
    ).toBe(false);
    expect(
      bookingDetailsSchema.safeParse({ name: 'Asha Rao', phone: '9876543210', payment_method: 'upi', email: 'bad' })
        .success,
    ).toBe(false);
    expect(
      bookingDetailsSchema.safeParse({ name: 'Asha Rao', phone: '9876543210', payment_method: 'upi', email: 'a@b.co' })
        .success,
    ).toBe(true);
  });

  it('requires at least one contact method on the contact form', () => {
    const base = { name: 'Asha Rao', message: 'Do you have VR slots tonight?' };
    expect(contactSchema.safeParse(base).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, phone: '9876543210' }).success).toBe(true);
    expect(contactSchema.safeParse({ ...base, email: 'asha@example.com' }).success).toBe(true);
    expect(contactSchema.safeParse({ ...base, email: 'nope' }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, phone: '', message: 'Hi' }).success).toBe(false);
  });

  it('validates membership enquiries and event registrations', () => {
    expect(enquirySchema.safeParse({ name: 'Asha Rao', phone: '9876543210', plan_id: '', message: '' }).success).toBe(
      true,
    );
    expect(enquirySchema.safeParse({ name: 'Asha Rao', phone: '123' }).success).toBe(false);
    expect(
      eventRegistrationSchema.safeParse({ name: 'Asha Rao', phone: '9876543210', email: '', notes: '' }).success,
    ).toBe(true);
    expect(eventRegistrationSchema.safeParse({ name: 'Asha Rao', phone: '9876543210', notes: 'x'.repeat(401) }).success).toBe(
      false,
    );
  });
});
