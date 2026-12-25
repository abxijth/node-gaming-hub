import { useDeferredValue, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Download, Loader2, RotateCcw, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { useAdminCollections } from '@/hooks/useAdminCollections';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError, rpc, todayIst } from '@/lib/admin';
import { prepareConfirmationWhatsApp } from '@/lib/confirmationWhatsApp';
import { downloadCsv } from '@/lib/csv';
import { formatIstDateTime } from '@/lib/time';
import type { Booking } from '@/lib/types';
import { formatPaise } from '@/lib/utils';
import { bookingConfirmedMessage, buildCustomerWhatsAppLink } from '@/lib/whatsapp';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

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
type LedgerView = 'review' | 'today' | 'history';
const PAGE_SIZE = 50;

export function PaymentsPage() {
  const queryClient = useQueryClient();
  const { data: site } = useSiteData();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get('view');
  const view: LedgerView = requestedView === 'today' || requestedView === 'history' ? requestedView : 'review';
  const reviewId = params.get('review');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const term = useDeferredValue(search.trim());
  const [date, setDate] = useState('');
  const [page, setPage] = useState(0);
  const [checkedReceipt, setCheckedReceipt] = useState(false);
  const [reviewing, setReviewing] = useState<{ payment: PaymentRow; action: ReviewAction } | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const day = todayIst();
  const collections = useAdminCollections(day);
  const selectedDate = view === 'today' ? day : view === 'history' ? date || null : null;
  const queryArgs = { p_view: view, p_date: selectedDate, p_search: term || null, p_status: statusFilter === 'all' ? null : statusFilter };

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments', queryArgs, page],
    queryFn: () => rpc<{ rows: PaymentRow[]; count: number }>('admin_payment_ledger', {
      ...queryArgs, p_offset: page * PAGE_SIZE, p_limit: PAGE_SIZE,
    }),
  });
  const filtered = paymentsQuery.data?.rows ?? [];
  const count = paymentsQuery.data?.count ?? 0;
  const bookingStates = useQuery({
    queryKey: ['upi-review-booking-states', filtered.map((row) => row.booking_id).filter(Boolean)],
    enabled: view === 'review' && filtered.some((row) => row.booking_id),
    refetchInterval: 30_000,
    queryFn: async () => {
      const ids = filtered.map((row) => row.booking_id).filter((id): id is string => Boolean(id));
      const { data, error: err } = await supabase.from('bookings')
        .select('id,status,expires_at').in('id', ids);
      if (err) throw err;
      return Object.fromEntries((data ?? []).map((row) => [row.id, row as { id: string; status: string; expires_at: string | null }]));
    },
  });

  const openReview = (payment: PaymentRow, action: ReviewAction) => {
    setReviewing({ payment, action });
    setNotes(payment.notes ?? '');
    setError(null);
    setCheckedReceipt(false);
  };

  useEffect(() => {
    if (!reviewId || !paymentsQuery.data) return;
    const payment = paymentsQuery.data.rows.find((row) => row.id === reviewId && row.status === 'pending_verification');
    if (payment) openReview(payment, 'verify');
    else toast.info('That payment is no longer in this verification queue.');
    const next = new URLSearchParams(params);
    next.delete('review');
    setParams(next, { replace: true });
  }, [params, paymentsQuery.data, reviewId, setParams]);

  const submitReview = async () => {
    if (!reviewing || (reviewing.action === 'verify' && !checkedReceipt)) return;
    const bookingId = reviewing.payment.booking_id;
    const canOpenMessage = reviewing.action === 'verify' && reviewing.payment.method === 'upi' &&
      Boolean(bookingId && reviewing.payment.booking?.customer_phone);
    const messageTab = prepareConfirmationWhatsApp(canOpenMessage);
    setBusy(true);
    setError(null);
    try {
      let wasPending = false;
      if (canOpenMessage && bookingId) {
        const { data } = await supabase.from('bookings').select('status').eq('id', bookingId).single();
        wasPending = data?.status === 'pending';
      }
      await rpc('admin_review_payment', {
        p_payment_id: reviewing.payment.id,
        p_action: reviewing.action,
        p_notes: notes.trim() || null,
      });
      const past: Record<ReviewAction, string> = { verify: 'verified', reject: 'rejected', refund: 'refunded' };
      toast.success(`Payment ${past[reviewing.action]}.`);
      if (wasPending && bookingId) {
        try {
          const { data, error: bookingError } = await supabase.from('bookings')
            .select('reference,customer_name,customer_phone,starts_at,total_paise,players,payment_method,payment_status,status,zone:zones(name)')
            .eq('id', bookingId).single();
          if (bookingError) throw bookingError;
          if (data.status === 'confirmed') {
            const url = buildCustomerWhatsAppLink(data.customer_phone,
              bookingConfirmedMessage(data as unknown as Booking, site?.settings ?? {}));
            if (!url) {
              messageTab.cancel();
              toast.warning('Booking confirmed, but this customer has no valid WhatsApp number.');
            } else if (!messageTab.open(url)) {
              toast.info('Booking confirmed. Open the booking’s WhatsApp button to send the customer their details.');
            }
          } else {
            messageTab.cancel(); // Partial payment or expired hold: do not claim confirmation.
          }
        } catch {
          messageTab.cancel();
          toast.warning('Payment verified. Check the booking before messaging the customer.');
        }
      } else {
        messageTab.cancel();
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-collections'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-booking-detail'] }),
      ]);
      setReviewing(null);
    } catch (err) {
      messageTab.cancel();
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const batchSize = 500;
      const rows: PaymentRow[] = [];
      for (let offset = 0; ; offset += batchSize) {
        const result = await rpc<{ rows: PaymentRow[]; count: number }>('admin_payment_ledger', {
          ...queryArgs, p_offset: offset, p_limit: batchSize,
        });
        rows.push(...result.rows);
        if (result.rows.length < batchSize || rows.length >= result.count) break;
      }
      downloadCsv(
        `payments-${todayIst()}.csv`,
        ['Date (IST)', 'Status', 'Amount (INR)', 'Method', 'Reference', 'Booking', 'Customer', 'Membership', 'Notes', 'Verified at (IST)'],
        rows.map((row) => [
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
    } catch (error) {
      toast.error(friendlyError(error, 'Could not export payments.'));
    } finally {
      setExporting(false);
    }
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
        description="Verify incoming payments, reconcile today’s takings, or find a past transaction."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void exportCsv()} disabled={!count || exporting}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <Tabs value={view} onValueChange={(value) => {
        setPage(0);
        setParams(value === 'review' ? {} : { view: value });
      }}>
        <TabsList aria-label="Payment views">
          <TabsTrigger value="review">To verify</TabsTrigger>
          <TabsTrigger value="today">Today’s collections</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === 'today' && (
        <section aria-label="Verified collections" className="flex flex-wrap items-baseline gap-x-8 gap-y-2 border-y py-3">
          {collections.isError ? <ErrorBlock message={friendlyError(collections.error)} onRetry={() => void collections.refetch()} /> : (
            <>
              <p className="text-sm">Verified total <strong className="ml-2 text-lg">{collections.data ? formatPaise(collections.data.total_paise) : '—'}</strong></p>
              {collections.data?.methods.map((entry) => <p className="text-sm capitalize text-muted-foreground" key={entry.method}>
                {entry.method} <strong className="ml-1 font-medium text-foreground">{formatPaise(entry.amount_paise)}</strong>
              </p>)}
            </>
          )}
        </section>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" aria-label="Search payments" placeholder="Search customer, reference or member code" value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        </div>
        {view === 'history' && <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setPage(0); }}>
          <SelectTrigger className="sm:w-52" aria-label="Payment status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pending_verification">Awaiting verification</SelectItem>
            <SelectItem value="verified">Verified</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="refunded">Refunded</SelectItem>
            <SelectItem value="all">All payments</SelectItem>
          </SelectContent>
        </Select>}
        {view === 'history' && <Input className="sm:w-auto" aria-label="Transaction date (IST)" type="date" value={date}
          onChange={(event) => { setDate(event.target.value); setPage(0); }} />}
      </div>

      {paymentsQuery.isLoading && <LoadingBlock label="Loading payments…" />}
      {paymentsQuery.isError && <ErrorBlock message={friendlyError(paymentsQuery.error)} onRetry={() => void paymentsQuery.refetch()} />}

      {paymentsQuery.data && (filtered.length === 0 ? (
        <EmptyBlock
          title={view === 'review' && !term ? 'No payments awaiting verification' : 'No matching payments'}
        />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>For</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Method / reference</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                   <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIstDateTime(view === 'today' ? row.verified_at ?? row.created_at : row.created_at)}</TableCell>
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
                   <TableCell className="whitespace-nowrap text-right font-medium">{formatPaise(row.amount_paise)}</TableCell>
                  <TableCell>
                    <p className="text-xs font-semibold uppercase">{row.method}</p>
                    {row.reference && <p className="text-xs text-muted-foreground">{row.reference}</p>}
                    {row.notes && <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-muted-foreground" title={row.notes}>{row.notes}</p>}
                  </TableCell>
                  <TableCell>
                     <Badge variant="outline" className={`font-medium ${STATUS_TONE[row.status]}`}>
                       {row.status === 'pending_verification' ? 'To verify' : row.status}
                     </Badge>
                    {row.status === 'pending_verification' && row.booking_id && bookingStates.data?.[row.booking_id] && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {bookingStates.data[row.booking_id].status === 'pending' && bookingStates.data[row.booking_id].expires_at
                          ? new Date(bookingStates.data[row.booking_id].expires_at!).getTime() <= Date.now()
                            ? 'Hold expired — reconcile only'
                            : `Hold until ${formatIstDateTime(bookingStates.data[row.booking_id].expires_at!)}`
                          : `Booking ${bookingStates.data[row.booking_id].status}`}
                      </p>
                    )}
                    {row.verified_at && <p className="mt-1 text-[10px] text-muted-foreground">{formatIstDateTime(row.verified_at)}</p>}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {row.status === 'pending_verification' && (
                        <>
                          <Button size="sm" onClick={() => openReview(row, 'verify')}>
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
      {paymentsQuery.data && count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, count)} of {count} payments</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={(page + 1) * PAGE_SIZE >= count} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}

      <Dialog open={Boolean(reviewing)} onOpenChange={(open) => { if (!open && !busy) setReviewing(null); }}>
        <DialogContent className="admin-workspace">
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
          {reviewing?.payment.booking_id && bookingStates.data?.[reviewing.payment.booking_id] && (
            <p className="text-sm text-amber-200">
              {(() => {
                const state = bookingStates.data[reviewing.payment.booking_id!];
                return state.status === 'expired' || state.status === 'cancelled' ||
                  (state.status === 'pending' && state.expires_at && Date.parse(state.expires_at) <= Date.now())
                  ? 'This slot is no longer held. If money arrived, reconcile the payment, then arrange a refund or a new available booking. Verification will NOT confirm the expired booking.'
                  : state.status === 'pending' && state.expires_at
                    ? `Slot held until ${formatIstDateTime(state.expires_at)}. A fully verified payment will confirm it if the hold is still active.`
                    : `Booking status: ${state.status}.`;
              })()}
            </p>
          )}
          {reviewing?.action === 'verify' && <div className="flex items-center gap-2">
            <Checkbox id="receipt-checked" checked={checkedReceipt} onCheckedChange={(value) => setCheckedReceipt(value === true)} />
            <Label htmlFor="receipt-checked">I matched the amount and reference in the payment app.</Label>
          </div>}
          {reviewing?.action === 'refund' && <p className="text-sm text-muted-foreground">Return the money before marking it refunded. This action only updates the ledger.</p>}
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
            <Button type="button" variant="outline" disabled={busy} onClick={() => setReviewing(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={reviewing?.action === 'reject' ? 'destructive' : 'default'}
              onClick={() => void submitReview()}
              disabled={busy || (reviewing?.action === 'verify' && !checkedReceipt)}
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
