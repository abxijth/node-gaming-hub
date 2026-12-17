import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Download, Loader2, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, StatCard } from '@/components/admin/ui';
import { friendlyError, rpc, todayIst } from '@/lib/admin';
import { downloadCsv } from '@/lib/csv';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import { formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

interface PaymentRow {
  id: string;
  amount_paise: number;
  method: string;
  reference: string | null;
  status: 'pending_verification' | 'verified' | 'rejected' | 'refunded';
  notes: string | null;
  created_at: string;
  verified_at: string | null;
  booking_id: string | null;
  membership_id: string | null;
  booking: { reference: string; customer_name: string; customer_phone: string | null } | null;
  membership: { member_code: string; customer: { name: string; phone: string } | null } | null;
}

const STATUS_TONE: Record<string, string> = {
  pending_verification: 'border-orange-500/30 bg-orange-500/15 text-orange-300',
  verified: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  rejected: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  refunded: 'border-zinc-500/30 bg-zinc-500/15 text-zinc-300',
};

type ReviewAction = 'verify' | 'reject' | 'refund';

export function PaymentsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('pending_verification');
  const [search, setSearch] = useState('');
  const [reviewing, setReviewing] = useState<{ payment: PaymentRow; action: ReviewAction } | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('payments')
        .select(
          'id, amount_paise, method, reference, status, notes, created_at, verified_at, booking_id, membership_id, booking:bookings(reference, customer_name, customer_phone), membership:memberships(member_code, customer:customers(name, phone))',
        )
        .order('created_at', { ascending: false })
        .limit(500);
      if (err) throw err;
      return (data ?? []) as unknown as PaymentRow[];
    },
  });

  const allRows = paymentsQuery.data ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!term) return true;
      const haystack = [
        row.reference ?? '',
        row.booking?.reference ?? '',
        row.booking?.customer_name ?? '',
        row.booking?.customer_phone ?? '',
        row.membership?.member_code ?? '',
        row.membership?.customer?.name ?? '',
        row.method,
      ];
      return haystack.some((value) => value.toLowerCase().includes(term));
    });
  }, [allRows, statusFilter, search]);

  const pending = allRows.filter((row) => row.status === 'pending_verification');
  const pendingTotal = pending.reduce((sum, row) => sum + row.amount_paise, 0);

  const openReview = (payment: PaymentRow, action: ReviewAction) => {
    setReviewing({ payment, action });
    setNotes(payment.notes ?? '');
    setError(null);
  };

  const submitReview = async () => {
    if (!reviewing) return;
    setBusy(true);
    setError(null);
    try {
      await rpc('admin_review_payment', {
        p_payment_id: reviewing.payment.id,
        p_action: reviewing.action,
        p_notes: notes.trim() || null,
      });
      const past: Record<ReviewAction, string> = { verify: 'verified', reject: 'rejected', refund: 'refunded' };
      toast.success(`Payment ${past[reviewing.action]}.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-booking-detail'] }),
      ]);
      setReviewing(null);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `payments-${todayIst()}.csv`,
      ['Date (IST)', 'Status', 'Amount (INR)', 'Method', 'Reference', 'Booking', 'Customer', 'Membership', 'Notes', 'Verified at (IST)'],
      filtered.map((row) => [
        formatIstDateTime(row.created_at),
        row.status,
        (row.amount_paise / 100).toFixed(2),
        row.method,
        row.reference ?? '',
        row.booking?.reference ?? '',
        row.booking?.customer_name ?? row.membership?.customer?.name ?? '',
        row.membership?.member_code ?? '',
        row.notes ?? '',
        row.verified_at ? formatIstDateTime(row.verified_at) : '',
      ]),
    );
  };

  const actionTitle: Record<ReviewAction, string> = {
    verify: 'Verify payment',
    reject: 'Reject payment',
    refund: 'Mark as refunded',
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Payments"
        description="All customer payments, membership payments and manual collections. Customer-submitted UPI references are never verified automatically — check your UPI app before verifying."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void paymentsQuery.refetch()} disabled={paymentsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${paymentsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Awaiting verification" value={pending.length} icon={<Loader2 className="h-4 w-4" />} tone="amber" />
        <StatCard label="Pending amount" value={formatPaise(pendingTotal)} icon={<Search className="h-4 w-4" />} tone="amber" />
        <StatCard label="Records loaded" value={allRows.length} icon={<Check className="h-4 w-4" />} tone="emerald" />
      </div>

      <div className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search reference, booking, customer or member code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pending_verification">Awaiting verification</SelectItem>
            <SelectItem value="verified">Verified</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="refunded">Refunded</SelectItem>
            <SelectItem value="all">All payments</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {paymentsQuery.isLoading && <LoadingBlock label="Loading payments…" />}
      {paymentsQuery.isError && <ErrorBlock message={friendlyError(paymentsQuery.error)} onRetry={() => void paymentsQuery.refetch()} />}

      {paymentsQuery.data && (filtered.length === 0 ? (
        <EmptyBlock
          title={statusFilter === 'pending_verification' ? 'No payments awaiting verification' : 'No payments found'}
          description="Payments recorded at the desk and membership payments also appear here under the other status tabs."
        />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>For</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Method / reference</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIstDateTime(row.created_at)}</TableCell>
                  <TableCell>
                    {row.booking ? (
                      <>
                        <p className="font-medium">{row.booking.customer_name}</p>
                        <p className="text-xs text-muted-foreground">Booking {row.booking.reference} · {row.booking.customer_phone ?? ''}</p>
                      </>
                    ) : row.membership ? (
                      <>
                        <p className="font-medium">{row.membership.customer?.name ?? 'Member'}</p>
                        <p className="text-xs text-muted-foreground">Membership {row.membership.member_code}</p>
                      </>
                    ) : (
                      <p className="text-muted-foreground">Other payment</p>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{formatPaise(row.amount_paise)}</TableCell>
                  <TableCell>
                    <p className="text-xs font-semibold uppercase">{row.method}</p>
                    {row.reference && <p className="font-mono text-xs text-muted-foreground">{row.reference}</p>}
                    {row.notes && <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-muted-foreground" title={row.notes}>{row.notes}</p>}
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONE[row.status]}`}>
                      {row.status.replace(/_/g, ' ')}
                    </span>
                    {row.verified_at && <p className="mt-1 text-[10px] text-muted-foreground">{formatIstDateTime(row.verified_at)}</p>}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {row.status === 'pending_verification' && (
                        <>
                          <Button size="sm" variant="success" onClick={() => openReview(row, 'verify')}>
                            <Check className="h-3.5 w-3.5" /> Verify
                          </Button>
                          <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => openReview(row, 'reject')}>
                            <X className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </>
                      )}
                      {row.status === 'verified' && (
                        <Button size="sm" variant="ghost" onClick={() => openReview(row, 'refund')}>
                          <RotateCcw className="h-3.5 w-3.5" /> Refund
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Showing {filtered.length} payment{filtered.length === 1 ? '' : 's'}.</p>

      <Dialog open={Boolean(reviewing)} onOpenChange={(open) => !open && setReviewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{reviewing ? actionTitle[reviewing.action] : ''}</DialogTitle>
            <DialogDescription>
              {reviewing && (
                <>
                  {formatPaise(reviewing.payment.amount_paise)} · {reviewing.payment.method.toUpperCase()}
                  {reviewing.payment.reference ? ` · Ref ${reviewing.payment.reference}` : ''} ·{' '}
                  {reviewing.payment.booking ? `Booking ${reviewing.payment.booking.reference}` : `Membership ${reviewing.payment.membership?.member_code ?? ''}`}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {reviewing?.action === 'verify' && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs text-amber-100">
              Confirm you have checked the payment in your UPI/bank app for the exact amount and reference before verifying.
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="rev-notes">Notes (optional)</Label>
            <Textarea id="rev-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReviewing(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={reviewing?.action === 'verify' ? 'success' : reviewing?.action === 'reject' ? 'destructive' : 'default'}
              onClick={() => void submitReview()}
              disabled={busy}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {reviewing ? actionTitle[reviewing.action] : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
