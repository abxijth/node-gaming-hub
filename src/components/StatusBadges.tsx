import { cn } from '@/lib/utils';
import { PAYMENT_STATUS_META, STATUS_META } from '@/lib/bookingStatus';
import type { BookingStatus, PaymentStatus } from '@/lib/types';

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
        meta.tone,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  const meta = PAYMENT_STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
        meta.tone,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
