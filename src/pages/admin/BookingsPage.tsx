import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Check,
  CreditCard,
  Download,
  Eye,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  UserX,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, paiseToRupees, rupeesToPaise } from '@/components/admin/ui';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/StatusBadges';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import { friendlyError, istInputToIso, rpc, todayIst } from '@/lib/admin';
import { ALLOWED_NEXT_STATUSES, PAYMENT_METHOD_LABELS } from '@/lib/bookingStatus';
import { downloadCsv } from '@/lib/csv';
import { getSettingString } from '@/lib/content';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime, formatIstRange } from '@/lib/time';
import type { AvailabilityResponse, Booking, BookingStatus, Payment, Quote, Zone } from '@/lib/types';
import { formatDuration, formatPaise } from '@/lib/utils';
import {
  bookingCancelledMessage,
  bookingConfirmedMessage,
  buildCustomerWhatsAppLink,
} from '@/lib/whatsapp';
import { toast } from 'sonner';

interface AdminBookingRow {
  id: string;
  reference: string;
  status: BookingStatus;
  source: 'online' | 'walk_in' | 'admin';
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  players: number;
  unit_count: number;
  starts_at: string;
  ends_at: string;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  payment_method: string;
  payment_status: 'unpaid' | 'pending_verification' | 'partial' | 'paid' | 'refunded';
  membership_id: string | null;
  membership_minutes: number;
  membership_deducted: boolean;
  promotion_name: string | null;
  customer_notes: string | null;
  admin_notes: string | null;
  cancelled_reason: string | null;
  expires_at: string | null;
  created_at: string;
  zone: { id: string; name: string; slug: string } | null;
  duration: { id: string; minutes: number; label: string | null } | null;
}

interface AdminBookingDetail extends AdminBookingRow {
  payments: Payment[];
  booking_resources: { resource: { id: string; code: string; name: string } | null; is_active: boolean }[];
  booking_status_history: { id: number; from_status: string | null; to_status: string; reason: string | null; created_at: string }[];
}

const SELECT_COLUMNS = `*, zone:zones(id, name, slug), duration:zone_durations(id, minutes, label)`;

function bookingMessage(booking: AdminBookingRow, settings: Record<string, unknown>): string {
  const asBooking = {
    ...booking,
    zone: booking.zone ? { ...booking.zone, accent: 'violet' as const } : null,
    resources: [],
  } as unknown as Booking;
  if (booking.status === 'cancelled') return bookingCancelledMessage(asBooking, settings);
  if (booking.status === 'pending') {
    const location = getSettingString(settings, 'address');
    return `Hi ${booking.customer_name}, we received your ${getSettingString(settings, 'business_name', 'Node Gaming Hub')} booking ${booking.reference} for ${booking.zone?.name ?? 'a session'} on ${formatIstDateTime(booking.starts_at)}. It is pending confirmation and our team will get back to you shortly.${location ? ` Address: ${location}.` : ''}`;
  }
  return bookingConfirmedMessage(asBooking, settings);
}

function NewWalkInDialog({
  open,
  onOpenChange,
  zones,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  zones: Zone[];
}) {
  const queryClient = useQueryClient();
  const [zoneId, setZoneId] = useState('');
  const [durationId, setDurationId] = useState('');
  const [players, setPlayers] = useState('1');
  const [startsAtInput, setStartsAtInput] = useState(() => `${todayIst()}T${new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16)}`);
  const [name, setName] = useState('Walk-in');
  const [phone, setPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('pay_at_venue');
  const [amountCollected, setAmountCollected] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [membershipCode, setMembershipCode] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const durations = zone?.durations ?? [];

  useEffect(() => {
    if (!open) return;
    if (!zoneId && zones.length) {
      setZoneId(zones[0].id);
      setDurationId(zones[0].durations?.[0]?.id ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, zones]);

  useEffect(() => {
    if (!zone) return;
    if (!durations.some((d) => d.id === durationId)) setDurationId(durations[0]?.id ?? '');
    const p = Number(players);
    if (!Number.isFinite(p) || p < zone.min_players) setPlayers(String(zone.min_players));
    if (p > zone.max_players) setPlayers(String(zone.max_players));
  }, [zone, durations, durationId, players]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!zone || !durationId) throw new Error('Choose a zone and session length.');
      if (!startsAtInput) throw new Error('Choose a start time.');
      const iso = istInputToIso(startsAtInput);
      const payload: Record<string, unknown> = {
        source: 'walk_in',
        allow_unaligned: true,
        zone_id: zone.id,
        duration_id: durationId,
        players: Number(players),
        starts_at: iso,
        name: name.trim() || 'Walk-in',
        phone: phone.trim(),
        payment_method: paymentMethod,
        customer_notes: notes.trim(),
        membership_code: membershipCode.trim(),
      };
      const amount = rupeesToPaise(amountCollected);
      if (amount > 0) {
        payload.payment_amount_paise = amount;
        payload.payment_collect_method = paymentMethod === 'pay_at_venue' ? 'cash' : paymentMethod;
        payload.payment_reference = paymentReference.trim();
      }
      return rpc<{ id: string; reference: string; total_paise: number }>('admin_create_booking', { p_payload: payload });
    },
    onSuccess: (booking) => {
      toast.success(`Walk-in created: ${booking.reference}`);
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      onOpenChange(false);
      setName('Walk-in');
      setPhone('');
      setAmountCollected('');
      setPaymentReference('');
      setMembershipCode('');
      setNotes('');
      setError(null);
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New walk-in booking</DialogTitle>
          <DialogDescription>Creates a confirmed booking immediately and allocates equipment.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Zone</Label>
            <Select value={zoneId} onValueChange={setZoneId}>
              <SelectTrigger>
                <SelectValue placeholder="Select zone" />
              </SelectTrigger>
              <SelectContent>
                {zones.map((z) => (
                  <SelectItem key={z.id} value={z.id}>
                    {z.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Session length</Label>
            <Select value={durationId} onValueChange={setDurationId}>
              <SelectTrigger>
                <SelectValue placeholder="Select length" />
              </SelectTrigger>
              <SelectContent>
                {durations.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.label || formatDuration(d.minutes)} — {formatPaise(d.price_paise)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="wi-start">Start (IST)</Label>
            <Input id="wi-start" type="datetime-local" value={startsAtInput} onChange={(e) => setStartsAtInput(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wi-players">Players</Label>
            <Input
              id="wi-players"
              type="number"
              min={zone?.min_players ?? 1}
              max={zone?.max_players ?? 5}
              value={players}
              onChange={(e) => setPlayers(e.target.value)}
            />
            {zone && (
              <p className="text-xs text-muted-foreground">
                Allowed: {zone.min_players}–{zone.max_players}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="wi-name">Customer name</Label>
            <Input id="wi-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wi-phone">Mobile (optional)</Label>
            <Input id="wi-phone" inputMode="numeric" placeholder="10-digit mobile" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wi-member">Membership code (optional)</Label>
            <Input id="wi-member" placeholder="NGH-XXXXXX" value={membershipCode} onChange={(e) => setMembershipCode(e.target.value.toUpperCase())} />
          </div>
          <div className="space-y-2">
            <Label>Payment method</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pay_at_venue">Pay at venue (unpaid)</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="card">Card</SelectItem>
                <SelectItem value="upi">UPI (manual)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {!membershipCode.trim() && paymentMethod !== 'pay_at_venue' && (
            <>
              <div className="space-y-2">
                <Label htmlFor="wi-amount">Amount collected now (₹)</Label>
                <Input
                  id="wi-amount"
                  inputMode="decimal"
                  placeholder="Leave blank if paying later"
                  value={amountCollected}
                  onChange={(e) => setAmountCollected(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wi-payref">Payment reference (optional)</Label>
                <Input id="wi-payref" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
              </div>
            </>
          )}
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="wi-notes">Notes (optional)</Label>
            <Textarea id="wi-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create walk-in
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RescheduleDialog({
  booking,
  onOpenChange,
}: {
  booking: AdminBookingRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [durationId, setDurationId] = useState('');
  const [players, setPlayers] = useState('1');
  const [dateKey, setDateKey] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const durationsQuery = useQuery({
    queryKey: ['admin-zone-durations', booking?.zone?.id],
    enabled: Boolean(booking?.zone?.id),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('zone_durations')
        .select('id, zone_id, minutes, price_paise, label, is_active, sort_order')
        .eq('zone_id', booking!.zone!.id)
        .eq('is_active', true)
        .order('sort_order');
      if (err) throw err;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!booking) return;
    setDurationId(booking.duration?.id ?? '');
    setPlayers(String(booking.players));
    // Use IST date from ISO
    const shifted = new Date(new Date(booking.starts_at).getTime() + 5.5 * 3600_000);
    setDateKey(shifted.toISOString().slice(0, 10));
    setStartsAt('');
    setError(null);
  }, [booking]);

  const duration = (durationsQuery.data ?? []).find((d) => d.id === durationId) ?? null;

  const availability = useQuery({
    queryKey: ['admin-reschedule-availability', booking?.zone?.id, dateKey, duration?.minutes, players],
    enabled: Boolean(booking && dateKey && duration && Number(players) > 0),
    queryFn: async () => {
      const response = await apiPost<{ availability: AvailabilityResponse }>('/api/availability', {
        zone_id: booking!.zone!.id,
        date: dateKey,
        duration_minutes: duration!.minutes,
        players: Number(players),
      });
      // Note: availability rejects dates beyond the public horizon; staff reschedules stay within it.
      return response.availability;
    },
    retry: false,
  });

  const quote = useQuery({
    queryKey: ['admin-reschedule-quote', booking?.zone?.id, durationId, players, startsAt],
    enabled: Boolean(booking && durationId && startsAt && Number(players) > 0),
    queryFn: async () => {
      const response = await apiPost<{ quote: Quote }>('/api/quote', {
        zone_id: booking!.zone!.id,
        duration_id: durationId,
        players: Number(players),
        starts_at: startsAt,
      });
      return response.quote;
    },
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: async () => {
      if (!booking || !startsAt) throw new Error('Choose a new start time.');
      return rpc('admin_reschedule_booking', {
        p_booking_id: booking.id,
        p_payload: { duration_id: durationId, players: Number(players), starts_at: startsAt },
      });
    },
    onSuccess: () => {
      toast.success('Booking rescheduled.');
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-detail', booking?.id] });
      onOpenChange(false);
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog
      open={Boolean(booking)}
      onOpenChange={(open) => {
        onOpenChange(open);
        if (!open) setStartsAt('');
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Reschedule {booking?.reference}</DialogTitle>
          <DialogDescription>
            {booking?.zone?.name} · Currently {booking ? formatIstRange(booking.starts_at, booking.ends_at) : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Session length</Label>
            <Select value={durationId} onValueChange={(value) => { setDurationId(value); setStartsAt(''); }}>
              <SelectTrigger>
                <SelectValue placeholder="Select length" />
              </SelectTrigger>
              <SelectContent>
                {(durationsQuery.data ?? []).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.label || formatDuration(d.minutes)} — {formatPaise(d.price_paise)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="rs-players">Players</Label>
            <Input
              id="rs-players"
              type="number"
              min={1}
              value={players}
              onChange={(e) => { setPlayers(e.target.value); setStartsAt(''); }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rs-date">Date</Label>
            <Input
              id="rs-date"
              type="date"
              value={dateKey}
              onChange={(e) => { setDateKey(e.target.value); setStartsAt(''); }}
            />
          </div>
          <div className="space-y-2">
            <Label>New start time (IST)</Label>
            <div className="rounded-xl border border-white/10 bg-background/40 p-2">
              {availability.isLoading ? (
                <p className="flex items-center gap-2 p-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking availability…
                </p>
              ) : availability.isError ? (
                <p className="p-1 text-xs text-rose-300">{friendlyError(availability.error, 'Could not load times.')}</p>
              ) : availability.data?.closed ? (
                <p className="p-1 text-xs text-muted-foreground">Closed on this date.</p>
              ) : (
                <div className="grid max-h-40 grid-cols-3 gap-1.5 overflow-y-auto p-1">
                  {(availability.data?.slots ?? []).map((slot) => (
                    <button
                      key={slot.starts_at}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setStartsAt(slot.starts_at)}
                      className={`rounded-lg border px-1.5 py-1.5 text-xs font-medium transition-colors ${
                        startsAt === slot.starts_at
                          ? 'border-primary bg-primary text-white'
                          : slot.available
                            ? 'border-white/10 bg-white/[0.03] hover:border-primary/50'
                            : 'cursor-not-allowed border-transparent text-muted-foreground/40 line-through'
                      }`}
                    >
                      {new Date(slot.starts_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}
                    </button>
                  ))}
                  {availability.data && availability.data.slots.length === 0 && (
                    <p className="col-span-3 p-1 text-xs text-muted-foreground">
                      {availability.data.reason || 'No slots on this date.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {quote.data && (
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-background/40 px-4 py-3 text-sm">
            <span className="text-muted-foreground">New total</span>
            <span className="font-semibold">
              {formatPaise(quote.data.total_paise)}
              {quote.data.discount_paise > 0 && (
                <span className="ml-2 text-xs font-normal text-emerald-300">
                  ({quote.data.promotion_name} applied)
                </span>
              )}
            </span>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending || !startsAt}>
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Confirm reschedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordPaymentDialog({
  booking,
  onClose,
}: {
  booking: AdminBookingRow | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    const due = Math.max(booking.total_paise - booking.amount_paid_paise, 0);
    setAmount(paiseToRupees(due));
    setMethod(booking.payment_method === 'pay_at_venue' ? 'cash' : booking.payment_method === 'membership' ? 'cash' : booking.payment_method);
    setReference('');
    setNotes('');
    setError(null);
  }, [booking]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!booking) throw new Error('No booking selected.');
      const paise = rupeesToPaise(amount);
      if (paise <= 0) throw new Error('Enter an amount greater than zero.');
      if (!['cash', 'card', 'upi', 'other'].includes(method)) throw new Error('Choose a valid payment method.');
      return rpc('admin_record_payment', {
        p_booking_id: booking.id,
        p_amount_paise: paise,
        p_method: method,
        p_reference: reference.trim() || null,
        p_notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      toast.success('Payment recorded.');
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open={Boolean(booking)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {booking?.reference} · {booking?.customer_name} · Due{' '}
            {booking ? formatPaise(Math.max(booking.total_paise - booking.amount_paid_paise, 0)) : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="pay-amount">Amount (₹)</Label>
            <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="upi">UPI (verified manually)</SelectItem>
                <SelectItem value="card">Card</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pay-ref">Reference (optional)</Label>
            <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR / receipt no." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pay-notes">Notes (optional)</Label>
            <Textarea id="pay-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BookingDetailDialog({
  bookingId,
  onClose,
  onReschedule,
  onRecordPayment,
}: {
  bookingId: string | null;
  onClose: () => void;
  onReschedule: (booking: AdminBookingRow) => void;
  onRecordPayment: (booking: AdminBookingRow) => void;
}) {
  const queryClient = useQueryClient();
  const { data: site } = useSiteData();
  const settings = site?.settings ?? {};
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ['admin-booking-detail', bookingId],
    enabled: Boolean(bookingId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('bookings')
        .select(
          `${SELECT_COLUMNS}, payments(*), booking_resources(is_active, resource:resources(id, code, name)), booking_status_history(id, from_status, to_status, reason, created_at)`,
        )
        .eq('id', bookingId!)
        .single();
      if (error) throw error;
      return data as unknown as AdminBookingDetail;
    },
  });

  const booking = detail.data ?? null;

  useEffect(() => {
    setShowCancel(false);
    setCancelReason('');
    setActionError(null);
  }, [bookingId]);

  const statusMutation = useMutation({
    mutationFn: async ({ status, reason }: { status: BookingStatus; reason?: string }) =>
      rpc('admin_update_booking_status', { p_booking_id: bookingId, p_new_status: status, p_reason: reason ?? null }),
    onSuccess: (_, vars) => {
      toast.success(`Booking marked ${vars.status.replace('_', ' ')}.`);
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-detail', bookingId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-memberships'] });
      setShowCancel(false);
      setCancelReason('');
      setActionError(null);
    },
    onError: (err) => setActionError(friendlyError(err)),
  });

  const unlinkMutation = useMutation({
    mutationFn: async () => rpc('admin_unlink_membership', { p_booking_id: bookingId }),
    onSuccess: () => {
      toast.success('Membership removed from booking. Payment is now due at the venue.');
      void queryClient.invalidateQueries({ queryKey: ['admin-booking-detail', bookingId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    },
    onError: (err) => setActionError(friendlyError(err)),
  });

  const nextStatuses = booking ? ALLOWED_NEXT_STATUSES[booking.status] ?? [] : [];
  const whatsappLink =
    booking && booking.customer_phone ? buildCustomerWhatsAppLink(booking.customer_phone, bookingMessage(booking, settings)) : null;
  const due = booking ? Math.max(booking.total_paise - booking.amount_paid_paise, 0) : 0;

  return (
    <Dialog open={Boolean(bookingId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        {detail.isLoading && <LoadingBlock label="Loading booking…" />}
        {detail.isError && <ErrorBlock message={friendlyError(detail.error)} onRetry={() => void detail.refetch()} />}
        {booking && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle>Booking {booking.reference}</DialogTitle>
                <BookingStatusBadge status={booking.status} />
                <PaymentStatusBadge status={booking.payment_status} />
              </div>
              <DialogDescription>
                {booking.source.replace('_', ' ')} · created {formatIstDateTime(booking.created_at)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5 text-sm">
              <div className="grid gap-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Customer</p>
                  <p className="mt-1 font-medium">{booking.customer_name}</p>
                  <p className="text-muted-foreground">{booking.customer_phone || 'No phone'}</p>
                  {booking.customer_email && <p className="text-muted-foreground">{booking.customer_email}</p>}
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Session</p>
                  <p className="mt-1 font-medium">
                    {booking.zone?.name} · {booking.duration ? formatDuration(booking.duration.minutes) : '—'}
                  </p>
                  <p className="text-muted-foreground">{formatIstRange(booking.starts_at, booking.ends_at)} IST</p>
                  <p className="text-muted-foreground">
                    {booking.players} player{booking.players > 1 ? 's' : ''} · {booking.unit_count} station{booking.unit_count > 1 ? 's' : ''}
                  </p>
                </div>
              </div>

              {booking.booking_resources.length > 0 && (
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Allocated equipment</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {booking.booking_resources.map((row, index) => (
                      <span
                        key={`${row.resource?.id ?? index}`}
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs ${
                          row.is_active ? 'border-white/15 text-foreground' : 'border-white/[0.06] text-muted-foreground line-through'
                        }`}
                      >
                        {row.resource?.code ?? row.resource?.name ?? 'Resource'}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 rounded-xl border border-white/[0.07] bg-background/40 p-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatPaise(booking.subtotal_paise)}</span>
                  </div>
                  {booking.discount_paise > 0 && (
                    <div className="flex justify-between gap-3 text-emerald-300">
                      <span>{booking.promotion_name ?? 'Discount'}</span>
                      <span>− {formatPaise(booking.discount_paise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 border-t border-white/[0.08] pt-1 font-semibold">
                    <span>Total</span>
                    <span>{formatPaise(booking.total_paise)}</span>
                  </div>
                  <div className="flex justify-between gap-3 text-muted-foreground">
                    <span>Paid</span>
                    <span>{formatPaise(booking.amount_paid_paise)}</span>
                  </div>
                  <div className="flex justify-between gap-3 font-medium">
                    <span>Due</span>
                    <span>{booking.membership_deducted ? formatPaise(0) : formatPaise(due)}</span>
                  </div>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    Payment method: <span className="text-foreground">{PAYMENT_METHOD_LABELS[booking.payment_method] ?? booking.payment_method}</span>
                  </p>
                  {booking.membership_id && (
                    <p>
                      Membership applied: {formatDuration(booking.membership_minutes)}{' '}
                      {booking.membership_deducted ? '(deducted)' : '(deducts at check-in)'}
                    </p>
                  )}
                  {booking.expires_at && booking.status === 'pending' && (
                    <p>Hold expires: <span className="text-amber-200">{formatIstDateTime(booking.expires_at)}</span></p>
                  )}
                  {booking.customer_notes && (
                    <p>
                      Customer notes: <span className="text-foreground">{booking.customer_notes}</span>
                    </p>
                  )}
                  {booking.cancelled_reason && <p>Cancellation reason: {booking.cancelled_reason}</p>}
                </div>
              </div>

              {booking.payments.length > 0 && (
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Payments</p>
                  <ul className="mt-2 space-y-2">
                    {booking.payments.map((payment) => (
                      <li key={payment.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs">
                        <div>
                          <p className="font-medium text-foreground">
                            {formatPaise(payment.amount_paise)} · {payment.method.toUpperCase()} · {payment.status.replace(/_/g, ' ')}
                          </p>
                          {payment.reference && <p className="font-mono text-muted-foreground">Ref: {payment.reference}</p>}
                          <p className="text-muted-foreground">{formatIstDateTime(payment.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {booking.booking_status_history.length > 0 && (
                <details className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Status history ({booking.booking_status_history.length})
                  </summary>
                  <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                    {booking.booking_status_history.map((row) => (
                      <li key={row.id}>
                        {formatIstDateTime(row.created_at)} — {row.from_status ? `${row.from_status} → ` : ''}
                        <span className="text-foreground">{row.to_status}</span>
                        {row.reason ? ` (${row.reason})` : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {showCancel && (
                <div className="space-y-2 rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
                  <Label htmlFor="cancel-reason">Cancellation reason</Label>
                  <Input
                    id="cancel-reason"
                    placeholder="e.g. Customer requested, payment not received…"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ status: 'cancelled', reason: cancelReason.trim() || 'Cancelled by staff' })}
                    >
                      Confirm cancellation
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setShowCancel(false)}>
                      Keep booking
                    </Button>
                  </div>
                </div>
              )}

              {actionError && (
                <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {actionError}
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
                {nextStatuses
                  .filter((status) => status !== 'cancelled')
                  .map((status) => (
                    <Button
                      key={status}
                      size="sm"
                      variant={status === 'confirmed' || status === 'checked_in' ? 'default' : 'outline'}
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ status })}
                    >
                      {status === 'checked_in' ? <Check className="h-4 w-4" /> : status === 'no_show' ? <UserX className="h-4 w-4" /> : null}
                      {status === 'confirmed'
                        ? 'Confirm'
                        : status === 'checked_in'
                          ? 'Check in'
                          : status === 'completed'
                            ? 'Complete'
                            : status === 'no_show'
                              ? 'No-show'
                              : status}
                    </Button>
                  ))}
                {nextStatuses.includes('cancelled') && !showCancel && (
                  <Button size="sm" variant="outline" className="text-rose-300" disabled={statusMutation.isPending} onClick={() => setShowCancel(true)}>
                    <X className="h-4 w-4" /> Cancel booking
                  </Button>
                )}
                {booking.status === 'pending' || booking.status === 'confirmed' ? (
                  <>
                    <Button size="sm" variant="outline" onClick={() => onReschedule(booking)}>
                      <CalendarClock className="h-4 w-4" /> Reschedule
                    </Button>
                    {due > 0 && booking.payment_method !== 'membership' && (
                      <Button size="sm" variant="outline" onClick={() => onRecordPayment(booking)}>
                        <CreditCard className="h-4 w-4" /> Record payment
                      </Button>
                    )}
                  </>
                ) : null}
                {booking.membership_id && !booking.membership_deducted && (booking.status === 'pending' || booking.status === 'confirmed') && (
                  <Button size="sm" variant="outline" disabled={unlinkMutation.isPending} onClick={() => unlinkMutation.mutate()}>
                    Remove membership
                  </Button>
                )}
                {whatsappLink && (
                  <Button asChild size="sm" variant="outline">
                    <a href={whatsappLink} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function BookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: site } = useSiteData();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') ?? 'all');
  const [dateFilter, setDateFilter] = useState(searchParams.get('date') ?? '');
  const [view, setView] = useState<'upcoming' | 'all'>('upcoming');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [rescheduleBooking, setRescheduleBooking] = useState<AdminBookingRow | null>(null);
  const [paymentBooking, setPaymentBooking] = useState<AdminBookingRow | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(searchParams.get('new') === '1');

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setWalkInOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings', status, dateFilter, view],
    queryFn: async () => {
      let query = supabase
        .from('bookings')
        .select(SELECT_COLUMNS)
        .order('starts_at', { ascending: view === 'upcoming' })
        .limit(400);
      if (status !== 'all') query = query.eq('status', status);
      if (dateFilter) {
        query = query
          .gte('starts_at', new Date(`${dateFilter}T00:00:00+05:30`).toISOString())
          .lte('starts_at', new Date(`${dateFilter}T23:59:59.999+05:30`).toISOString());
      }
      if (view === 'upcoming') {
        query = query.gte('ends_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as AdminBookingRow[];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = bookingsQuery.data ?? [];
    if (!term) return rows;
    return rows.filter((row) =>
      [row.reference, row.customer_name, row.customer_phone ?? '', row.zone?.name ?? ''].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  }, [bookingsQuery.data, search]);

  const exportCsv = () => {
    downloadCsv(
      `bookings-${todayIst()}.csv`,
      ['Reference', 'Status', 'Source', 'Customer', 'Phone', 'Zone', 'Players', 'Starts at (IST)', 'Ends at (IST)', 'Total (INR)', 'Paid (INR)', 'Payment method', 'Payment status', 'Created at (IST)'],
      filtered.map((row) => [
        row.reference,
        row.status,
        row.source,
        row.customer_name,
        row.customer_phone ?? '',
        row.zone?.name ?? '',
        row.players,
        formatIstDateTime(row.starts_at),
        formatIstDateTime(row.ends_at),
        (row.total_paise / 100).toFixed(2),
        (row.amount_paid_paise / 100).toFixed(2),
        row.payment_method,
        row.payment_status,
        formatIstDateTime(row.created_at),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Bookings"
        description="Confirm, check in, reschedule, cancel and take payments for online and walk-in bookings."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void bookingsQuery.refetch()} disabled={bookingsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${bookingsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => setWalkInOpen(true)}>
              <Plus className="h-4 w-4" /> New walk-in
            </Button>
          </>
        }
      />

      <div className="surface flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search reference, name, phone or zone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex">
          <Select
            value={view}
            onValueChange={(value) => setView(value as 'upcoming' | 'all')}
          >
            <SelectTrigger className="lg:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="upcoming">Upcoming</SelectItem>
              <SelectItem value="all">All time</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="lg:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'expired', 'no_show'].map((value) => (
                <SelectItem key={value} value={value}>
                  {value.replace('_', ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="lg:w-40"
            aria-label="Filter by date"
          />
          {dateFilter && (
            <Button variant="ghost" size="sm" onClick={() => setDateFilter('')}>
              Clear date
            </Button>
          )}
        </div>
      </div>

      {bookingsQuery.isLoading && <LoadingBlock label="Loading bookings…" />}
      {bookingsQuery.isError && <ErrorBlock message={friendlyError(bookingsQuery.error)} onRetry={() => void bookingsQuery.refetch()} />}

      {!bookingsQuery.isLoading && !bookingsQuery.isError && (
        <>
          {filtered.length === 0 ? (
            <EmptyBlock
              title="No bookings found"
              description="Try changing the filters, or create a walk-in booking for someone at the desk."
            />
          ) : (
            <div className="surface overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Booking</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Session</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row) => {
                    const due = Math.max(row.total_paise - row.amount_paid_paise, 0);
                    const whatsapp = row.customer_phone
                      ? buildCustomerWhatsAppLink(row.customer_phone, bookingMessage(row, site?.settings ?? {}))
                      : null;
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold">{row.reference}</p>
                          <p className="mt-0.5 text-[11px] capitalize text-muted-foreground">{row.source.replace('_', ' ')}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{row.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{row.customer_phone || '—'}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <p className="font-medium">{row.zone?.name ?? '—'}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatIstDateTime(row.starts_at)}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.players}p · {row.duration ? formatDuration(row.duration.minutes) : ''}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{formatPaise(row.total_paise)}</p>
                          {row.membership_id ? (
                            <p className="text-[11px] text-secondary">Membership{row.membership_deducted ? ' · used' : ''}</p>
                          ) : due > 0 ? (
                            <p className="text-[11px] text-amber-200">Due {formatPaise(due)}</p>
                          ) : (
                            <p className="text-[11px] text-emerald-300">Paid</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <BookingStatusBadge status={row.status} />
                            {row.payment_status === 'pending_verification' && <PaymentStatusBadge status={row.payment_status} />}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            {row.status === 'pending' && (
                              <Button size="sm" variant="outline" title="Confirm booking" onClick={() => setDetailId(row.id)}>
                                <Check className="h-4 w-4" /> Confirm
                              </Button>
                            )}
                            {whatsapp && (
                              <Button asChild size="icon" variant="ghost" title="WhatsApp customer">
                                <a href={whatsapp} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${row.customer_name}`}>
                                  <MessageCircle className="h-4 w-4" />
                                </a>
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => setDetailId(row.id)}>
                              <Eye className="h-4 w-4" /> View
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Showing {filtered.length} booking{filtered.length === 1 ? '' : 's'}. {view === 'upcoming' ? 'Past sessions are hidden — switch to “All time” to see them.' : ''}
          </p>
        </>
      )}

      <BookingDetailDialog
        bookingId={detailId}
        onClose={() => setDetailId(null)}
        onReschedule={(booking) => {
          setDetailId(null);
          setRescheduleBooking(booking);
        }}
        onRecordPayment={(booking) => {
          setDetailId(null);
          setPaymentBooking(booking);
        }}
      />
      <NewWalkInDialog open={walkInOpen} onOpenChange={setWalkInOpen} zones={site?.zones ?? []} />
      <RescheduleDialog booking={rescheduleBooking} onOpenChange={(open) => !open && setRescheduleBooking(null)} />
      <RecordPaymentDialog booking={paymentBooking} onClose={() => setPaymentBooking(null)} />
    </div>
  );
}
