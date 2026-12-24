import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader, ConfirmDialog, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAdminCollections } from '@/hooks/useAdminCollections';
import { friendlyError, rpc } from '@/lib/admin';
import { formatIstDateTime, formatIstRange, formatIstTime } from '@/lib/time';
import type { BookingStatus, PaymentStatus } from '@/lib/types';
import { cn, formatPaise } from '@/lib/utils';
import { BookingDialogs } from './BookingsPage';

type ReceptionBooking = {
  id: string;
  reference: string;
  customer_name: string;
  starts_at: string;
  ends_at: string;
  status: 'pending' | 'confirmed' | 'checked_in';
  payment_status: PaymentStatus;
  payment_method: string;
  expires_at: string | null;
  experience: string;
  station_ids: string[];
};

interface ReceptionSnapshot {
  venue_open: boolean;
  stations: { id: string; code: string; name: string; experience: string; is_active: boolean; closure: string | null }[];
  bookings: ReceptionBooking[];
  payment_queue: { id: string; customer_name: string | null; amount_paise: number; reference: string | null }[];
  pending_payments: number;
}

const statusTone = {
  active: 'border-primary/40 bg-accent text-accent-foreground',
  waiting: 'border-amber-400/40 text-amber-300',
  open: 'border-emerald-400/35 text-emerald-300',
  closed: 'text-muted-foreground',
};

function liveLabel(booking: ReceptionBooking | undefined, now: number) {
  if (booking?.status !== 'checked_in') return null;
  const minutes = Math.ceil((Date.parse(booking.ends_at) - now) / 60_000);
  if (minutes <= 0) return 'Time up';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h ${rest}m left` : `${minutes} min left`;
}

export function DashboardPage() {
  const client = useQueryClient();
  const [now, setNow] = useState(Date.now);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<ReceptionBooking | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const desk = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => rpc<ReceptionSnapshot>('admin_reception_snapshot'),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const collections = useAdminCollections();
  const transition = useMutation({
    mutationFn: ({ id, status }: { id: string; status: BookingStatus }) =>
      status === 'checked_in' ? rpc('admin_check_in_at_reception', { p_booking_id: id })
        : rpc('admin_update_booking_status', { p_booking_id: id, p_new_status: status }),
    onMutate: () => setActionError(null),
    onSuccess: (_, { status }) => {
      setFinishing(null);
      toast.success(status === 'checked_in' ? 'Customer checked in.' : status === 'completed' ? 'Session ended.' : 'Booking confirmed.');
      for (const key of ['admin-dashboard', 'admin-calendar', 'admin-bookings', 'admin-booking-detail', 'admin-memberships']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (error) => {
      setActionError(friendlyError(error));
      void desk.refetch();
    },
  });
  const expiry = useMutation({
    mutationFn: () => rpc('admin_run_maintenance'),
    onSuccess: () => {
      toast.success('Expired holds and memberships checked.');
      void desk.refetch();
      void client.invalidateQueries({ queryKey: ['admin-bookings'] });
      void client.invalidateQueries({ queryKey: ['admin-memberships'] });
    },
    onError: (error) => toast.error(friendlyError(error)),
  });

  const snapshot = desk.data;
  const bookings = (snapshot?.bookings ?? []).filter((row) => row.status !== 'pending' || !row.expires_at || Date.parse(row.expires_at) > now);
  const arrivals = bookings.filter((row) => row.status === 'confirmed' && Date.parse(row.ends_at) > now);
  const pending = bookings.filter((row) => row.status === 'pending');
  const active = bookings.filter((row) => row.status === 'checked_in');
  const nowLabel = formatIstTime(new Date(now).toISOString());

  function start(booking: ReceptionBooking) {
    if (booking.payment_status === 'paid' || booking.payment_method === 'membership') {
      transition.mutate({ id: booking.id, status: 'checked_in' });
    } else {
      setDetailId(booking.id);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Reception" description={`${formatIstDateTime(new Date(now).toISOString())} IST`}
        actions={
          <div className="flex items-center gap-3">
            {snapshot && <span className="text-sm text-muted-foreground">{snapshot.venue_open ? 'Within opening hours' : 'Outside opening hours'}</span>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Reception actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => { void desk.refetch(); void collections.refetch(); }}>Refresh reception</DropdownMenuItem>
                <DropdownMenuItem disabled={expiry.isPending} onSelect={() => expiry.mutate()}>Run expiry check</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        } />
      {desk.isPending && <LoadingBlock label="Loading station availability…" />}
      {desk.isError && <ErrorBlock message={friendlyError(desk.error, 'Could not refresh station availability.')} onRetry={() => void desk.refetch()} />}
      {actionError && !finishing && <ErrorBlock message={actionError} />}
      {snapshot && (
        <div className="grid items-start gap-7 min-[960px]:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-7">
            <section aria-labelledby="station-heading">
              <div className="flex items-center justify-between gap-4 pb-3">
                <h2 id="station-heading" className="text-lg font-semibold">Stations</h2>
                <span className="text-sm text-muted-foreground">{active.length} in session · {nowLabel}</span>
              </div>
              <ul className="divide-y rounded-md border bg-card">
                {!snapshot.stations.length && <li className="p-4 text-sm text-muted-foreground">No stations are configured.</li>}
                {snapshot.stations.map((station) => {
                  const assigned = bookings.filter((row) => row.station_ids.includes(station.id));
                  const running = assigned.find((row) => row.status === 'checked_in');
                  const current = running ?? assigned.find((row) => Date.parse(row.starts_at) <= now && Date.parse(row.ends_at) > now);
                  const next = assigned.find((row) => row !== current && Date.parse(row.starts_at) > now);
                  const unavailable = !station.is_active || Boolean(station.closure) || !snapshot.venue_open;
                  const remaining = liveLabel(current, now);
                  const tone = current ? running && remaining !== 'Time up' ? 'active' : 'waiting' : unavailable ? 'closed' : 'open';
                  const status = running ? remaining === 'Time up' ? 'Time up' : 'In session'
                    : current ? current.status === 'pending' ? 'On hold' : 'Awaiting check-in'
                      : unavailable ? !station.is_active ? 'Offline' : 'Closed' : 'Available';

                  return (
                    <li key={station.id} className="grid gap-2 p-4 sm:grid-cols-[minmax(8rem,0.8fr)_minmax(0,1.2fr)_9rem] sm:items-center sm:gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold">{station.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{station.experience} · {station.code}</p>
                      </div>
                      <div className="min-w-0 space-y-1">
                        {current ? (
                          <>
                            <button type="button" className="text-left text-sm font-medium hover:underline" onClick={() => setDetailId(current.id)}>{current.customer_name}</button>
                            <p className="text-xs text-muted-foreground">{formatIstRange(current.starts_at, current.ends_at)}{remaining && remaining !== 'Time up' ? ` · ${remaining}` : ''}</p>
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground">{station.closure || (next ? `Next ${formatIstTime(next.starts_at)} · ${next.customer_name}` : 'No upcoming assignment')}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <Badge variant="outline" className={cn('whitespace-nowrap font-medium', statusTone[tone])}>{status}</Badge>
                        {running && <Button size="sm" variant="outline" disabled={transition.isPending} onClick={() => { setActionError(null); setFinishing(running); }}>End</Button>}
                        {current?.status === 'confirmed' && (
                          <Button size="sm" variant="outline" disabled={transition.isPending} onClick={() => start(current)}>
                            {current.payment_status === 'paid' || current.payment_method === 'membership' ? 'Check in' : 'Open booking'}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section aria-labelledby="arrivals-heading">
              <div className="flex items-center justify-between gap-3 border-b pb-2">
                <h2 id="arrivals-heading" className="text-lg font-semibold">Arrivals</h2>
                <Button asChild size="sm" variant="ghost"><Link to="/admin/calendar">View calendar <ArrowUpRight /></Link></Button>
              </div>
              {!arrivals.length && <p className="py-4 text-sm text-muted-foreground">No confirmed arrivals in the next 36 hours.</p>}
              <ul className="divide-y">
                {arrivals.slice(0, 8).map((booking) => (
                  <li key={booking.id} className="flex items-center gap-3 py-3 text-sm">
                    <time className="min-w-[7rem] text-muted-foreground" dateTime={booking.starts_at}>{formatIstDateTime(booking.starts_at)}</time>
                    <div className="min-w-0 flex-1"><p className="font-medium">{booking.customer_name}</p><p className="text-xs text-muted-foreground">{booking.experience} · {booking.reference}</p></div>
                    <Button size="sm" variant="ghost" onClick={() => setDetailId(booking.id)}>Open</Button>
                  </li>
                ))}
              </ul>
              {arrivals.length > 8 && <Button asChild variant="link" size="sm"><Link to="/admin/bookings?status=confirmed">View all arrivals</Link></Button>}
            </section>
          </div>
          <aside className="space-y-6">
            <section aria-labelledby="attention-heading">
              <h2 id="attention-heading" className="border-b pb-3 text-lg font-semibold">Needs attention</h2>
              <div className="py-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Booking confirmations</h3>
                  {pending.length > 0 && <Badge variant="outline" className={statusTone.waiting}>{pending.length}</Badge>}
                </div>
                {!pending.length && <p className="mt-2 text-sm text-muted-foreground">No bookings waiting for confirmation.</p>}
                <ul className="mt-1 divide-y">
                  {pending.slice(0, 5).map((booking) => (
                    <li className="flex items-center justify-between gap-2 py-2 text-sm" key={booking.id}>
                      <div>
                        <p>{booking.customer_name}</p>
                        <p className="text-xs text-muted-foreground">{booking.reference} · {booking.experience}</p>
                        <p className="text-xs text-muted-foreground">{formatIstDateTime(booking.starts_at)}</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setDetailId(booking.id)}>Review</Button>
                    </li>
                  ))}
                </ul>
                {pending.length > 5 && <Button asChild variant="link" size="sm"><Link to="/admin/bookings?status=pending">View confirmations</Link></Button>}
              </div>
              <div className="border-t py-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Payment verification</h3>
                  {snapshot.pending_payments > 0 && <Badge variant="outline" className={statusTone.waiting}>{snapshot.pending_payments}</Badge>}
                </div>
                {!snapshot.pending_payments && <p className="mt-2 text-sm text-muted-foreground">No payments waiting.</p>}
                <ul className="mt-1 divide-y">
                  {snapshot.payment_queue.map((payment) => (
                    <li key={payment.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <div><p>{payment.customer_name ?? 'Customer'} · {formatPaise(payment.amount_paise)}</p><p className="text-xs text-muted-foreground">{payment.reference ?? 'No reference'}</p></div>
                      <Button asChild variant="ghost" size="sm"><Link to={`/admin/payments?review=${payment.id}`}>Review</Link></Button>
                    </li>
                  ))}
                </ul>
                {snapshot.pending_payments > 5 && <Button asChild variant="link" size="sm"><Link to="/admin/payments">View verification queue</Link></Button>}
              </div>
            </section>
            <section aria-labelledby="collections-heading" className="border-y py-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="collections-heading" className="text-sm font-semibold">Collected today</h2>
                <Button asChild size="sm" variant="ghost"><Link to="/admin/payments?view=today">Ledger <ArrowUpRight /></Link></Button>
              </div>
              {collections.isError && <ErrorBlock message={friendlyError(collections.error)} onRetry={() => void collections.refetch()} />}
              {!collections.isError && <p className="mt-1 text-2xl font-semibold">{collections.data ? formatPaise(collections.data.total_paise) : '—'}</p>}
              {collections.data && <p className="mt-1 text-xs text-muted-foreground">{collections.data.count} verified payments</p>}
            </section>
          </aside>
        </div>
      )}
      <BookingDialogs bookingId={detailId} onClose={() => setDetailId(null)} />
      <ConfirmDialog open={Boolean(finishing)} onOpenChange={(open) => { if (!open && !transition.isPending) { setFinishing(null); setActionError(null); } }}
        title="End this session?" description={finishing ? `${finishing.customer_name} · ${finishing.reference}. This releases the assigned station.` : undefined}
        confirmLabel="End session" busy={transition.isPending}
        onConfirm={() => { if (finishing) transition.mutate({ id: finishing.id, status: 'completed' }); }}>
        {actionError && <ErrorBlock message={actionError} />}
      </ConfirmDialog>
    </div>
  );
}
