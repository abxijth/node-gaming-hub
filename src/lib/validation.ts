import { z } from 'zod';

export const phoneField = z
  .string()
  .trim()
  .min(10, 'Enter a valid 10-digit mobile number')
  .max(20)
  .transform((value) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    return digits;
  })
  .refine((value) => /^[6-9][0-9]{9}$/.test(value), 'Enter a valid 10-digit mobile number');

export const bookingDetailsSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(80, 'Name is too long'),
  phone: phoneField,
  email: z.union([z.string().trim().email('Enter a valid email address'), z.literal('')]).optional(),
  payment_method: z.enum(['pay_at_venue', 'upi']),
  sms_opt_in: z.boolean().default(false),
  membership_code: z
    .string()
    .trim()
    .max(30, 'Member code is too long')
    .optional()
    .or(z.literal('')),
  customer_notes: z.string().trim().max(500, 'Please keep notes under 500 characters').optional().or(z.literal('')),
});

export type BookingDetailsValues = z.input<typeof bookingDetailsSchema>;
export type BookingDetailsParsed = z.output<typeof bookingDetailsSchema>;

export const contactSchema = z
  .object({
    name: z.string().trim().min(2, 'Please enter your name').max(80),
    phone: z.union([phoneField, z.literal('')]).optional(),
    email: z.union([z.string().trim().email('Enter a valid email address'), z.literal('')]).optional(),
    subject: z.string().trim().max(120).optional().or(z.literal('')),
    message: z.string().trim().min(5, 'Please enter a message').max(2000),
  })
  .refine((data) => Boolean(data.phone) || Boolean(data.email), {
    message: 'Add a mobile number or email so we can reply',
    path: ['phone'],
  });

export type ContactFormValues = z.input<typeof contactSchema>;

export const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(80),
  phone: phoneField,
  plan_id: z.string().optional().or(z.literal('')),
  message: z.string().trim().max(800).optional().or(z.literal('')),
});

export type EnquiryFormValues = z.input<typeof enquirySchema>;

export const eventRegistrationSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(80),
  phone: phoneField,
  email: z.union([z.string().trim().email('Enter a valid email address'), z.literal('')]).optional(),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});

export type EventRegistrationValues = z.input<typeof eventRegistrationSchema>;
