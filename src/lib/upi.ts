/** A UPI intent only requests payment; it is not a receipt or a verification. */
export function buildUpiPaymentUrl(upiId: string, name: string, amountPaise: number, reference: string): string {
  if (!upiId.trim() || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('A valid UPI ID and positive payment amount are required.');
  }
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: name.trim(),
    am: (amountPaise / 100).toFixed(2),
    cu: 'INR',
    tn: reference,
  });
  return `upi://pay?${params.toString()}`;
}
