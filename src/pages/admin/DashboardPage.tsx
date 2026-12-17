import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  Clock,
  CreditCard,
  RefreshCw,
  Ticket,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, StatCard } from '@/components/admin/ui';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/StatusBadges';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime, formatIstTime } from '@/lib/time';
import { friendlyError, rpc } from '@/lib/admin';
import { formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

function istDayBounds(): { start: string; end: string } {
  const now = new Date();
  const shifted = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const day = shifted.toISOString().slice(0, 10);
  return {
    start: new Date(`${day}T00:00:00+05:30`).toISOString(),
    end: new Date(`${day}T23:59:59.999+05:30`).toISOString(),
  };
}

interface UpcomingRow {
  id: string;
  reference: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'expired' | 'no_show';
  payment_status: 'unpaid' | 'pending_verification' | 'partial' | 'paid' | 'refunded';
  customer_name: string;
  customer_phone: string | null;
  players: number;
  starts_at: string;
  total_paise: number;
  zone: { name: string } | null;
}

interface PendingPaymentRow {
  id: string;
  amount_paise: number;
  method: string;
  reference: string | null;
  created_at: string;
  booking: { reference: string; customer_name: string } | null;
  membership_id: string | null;
}

export function DashboardPage() {
  const stats = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const { start, end } = istDayBounds();
      const nowIso = new Date().toISOString();
      const soonIso = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString();

      const [todayBookings, pendingPayments, upcoming, activeMembers, todayPayments] = await Promise.all([
        supabase
          .from('bookings')
          .select('id, status, total_paise, payment_status, starts_at, zone:zones(name)')
          .gte('starts_at', start)
          .lte('starts_at', end),
        supabase
          .from('payments')
          .select('id, amount_paise, method, reference, created_at, membership_id, booking:bookings(reference, customer_name)')
          .eq('status', 'pending_verification')
          .order('created_at', { ascending: true })
          .limit(10),
        supabase
          .from('bookings')
          .select('id, reference, status, payment_status, customer_name, customer_phone, players, starts_at, total_paise, zone:zones(name)')
          .in('status', ['pending', 'confirmed', 'checked_in'])
          .gte('starts_at', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString())
          .lte('starts_at', soonIso)
          .order('starts_at', { ascending: true })
          .limit(8),
        supabase
          .from('memberships')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'active')
          .gte('expires_at', nowIso),
        supabase
          .from('payments')
          .select('amount_paise, status')
          .eq('status', 'verified')
          .gte('verified_at', start)
          .lte('verified_at', end),
      ]);

      const error = todayBookings.error ?? pendingPayments.error ?? upcoming.error ?? activeMembers.error ?? todayPayments.error;
      if (error) throw error;

      const todayRows = (todayBookings.data ?? []) as unknown as { status: string; starts_at: string; total_paise: number; zone: { name: string } | null }[];
      const revenueToday = (todayPayments.data ?? []).reduce((sum, row) => sum + (row.amount_paise ?? 0), 0);
      const pendingCount = todayRows.filter((row) => row.status === 'pending').length;

      return {
        todayCount: todayRows.length,
        todayRevenue: revenueToday,
        pendingToday: pendingCount,
        pendingPayments: (pendingPayments.data ?? []) as unknown as PendingPaymentRow[],
        upcoming: (upcoming.data ?? []) as unknown as UpcomingRow[],
        activeMembers: activeMembers.count ?? 0,
      };
    },
    refetchInterval: 60_000,
  });

  const runMaintenance = async () => {
    try {
      const result = await rpc<{ expired_bookings: number; expired_memberships: number }>('admin_run_maintenance');
      toast.success(
        `Maintenance complete: ${result.expired_bookings} hold${result.expired_bookings === 1 ? '' : 's'} expired, ${result.expired_memberships} membership${result.expired_memberships === 1 ? '' : 's'} expired.`,
      );
      void stats.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Maintenance failed.');
    }
  };

  const data = stats.data;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Dashboard"
        description="Today’s activity and tasks that need attention."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void stats.refetch()} disabled={stats.isFetching}>
              <RefreshCw className={`h-4 w-4 ${stats.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={() => void runMaintenance()}>
              <Clock className="h-4 w-4" /> Run expiry check
            </Button>
            <Button asChild size="sm">
              <Link to="/admin/bookings?new=1">New walk-in</Link>
            </Button>
          </>
        }
      />

      {stats.isLoading && <LoadingBlock label="Loading dashboard…" />}
      {stats.isError && <ErrorBlock message={friendlyError(stats.error)} onRetry={() => void stats.refetch()} />}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Sessions today" value={data.todayCount} hint={`${data.pendingToday} awaiting confirmation`} icon={<CalendarCheck className="h-4 w-4" />} tone="violet" />
            <StatCard label="Collected today" value={formatPaise(data.todayRevenue)} hint="Verified payments recorded today" icon={<CreditCard className="h-4 w-4" />} tone="emerald" />
            <StatCard label="Payments to verify" value={data.pendingPayments.length} hint="Customer-submitted UPI references" icon={<AlertTriangle className="h-4 w-4" />} tone="amber" />
            <StatCard label="Upcoming (36 hrs)" value={data.upcoming.length} hint="Pending, confirmed & in-session" icon={<Ticket className="h-4 w-4" />} tone="cyan" />
            <StatCard label="Active memberships" value={data.activeMembers} hint="Not expired" icon={<Wallet className="h-4 w-4" />} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <div className="surface overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] p-5">
                <div>
                  <h2 className="font-semibold">Upcoming sessions</h2>
                  <p className="text-xs text-muted-foreground">Next 36 hours, including sessions currently underway.</p>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/admin/bookings">
                    All bookings <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
              {data.upcoming.length === 0 ? (
                <div className="p-5">
                  <EmptyBlock title="No upcoming sessions" description="New online bookings and walk-ins will appear here." />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Session</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.upcoming.map((booking) => (
                      <TableRow key={booking.id}>
                        <TableCell className="whitespace-nowrap">
                          <p className="font-medium">{formatIstTime(booking.starts_at)}</p>
                          <p className="text-xs text-muted-foreground">{formatIstDateTime(booking.starts_at).split('•')[0]}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{booking.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{booking.customer_phone}</p>
                        </TableCell>
                        <TableCell>
                          <p>{booking.zone?.name ?? '—'}</p>
                          <p className="text-xs text-muted-foreground">{booking.players} player{booking.players > 1 ? 's' : ''} · {booking.reference}</p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <BookingStatusBadge status={booking.status} />
                            {booking.payment_status === 'pending_verification' && <PaymentStatusBadge status={booking.payment_status} />}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">{formatPaise(booking.total_paise)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>

            <div className="space-y-5">
              <div className="surface overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] p-5">
                  <div>
                    <h2 className="font-semibold">Payments to verify</h2>
                    <p className="text-xs text-muted-foreground">Never auto-verified — check each manually.</p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/admin/payments">Review</Link>
                  </Button>
                </div>
                {data.pendingPayments.length === 0 ? (
                  <p className="p-5 text-sm text-muted-foreground">No payments waiting for verification.</p>
                ) : (
                  <ul className="divide-y divide-white/[0.06]">
                    {data.pendingPayments.map((payment) => (
                      <li key={payment.id} className="flex items-start justify-between gap-3 p-4 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {payment.booking ? payment.booking.customer_name : 'Membership payment'}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {payment.booking ? `Booking ${payment.booking.reference}` : 'Membership activation/renewal'} · {payment.method.toUpperCase()}
                            {payment.reference ? ` · ${payment.reference}` : ''}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{formatIstDateTime(payment.created_at)}</p>
                        </div>
                        <span className="whitespace-nowrap font-semibold text-amber-200">{formatPaise(payment.amount_paise)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="surface p-5">
                <h2 className="font-semibold">Quick actions</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" size="sm" className="justify-start">
                    <Link to="/admin/bookings?status=pending">
                      <Ticket className="h-4 w-4" /> Confirm bookings
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="justify-start">
                    <Link to="/admin/memberships">
                      <Wallet className="h-4 w-4" /> Activate member
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="justify-start">
                    <Link to="/admin/customers">
                      <UsersRound className="h-4 w-4" /> Customers
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="justify-start">
                    <Link to="/admin/calendar">
                      <CalendarCheck className="h-4 w-4" /> Calendar
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
