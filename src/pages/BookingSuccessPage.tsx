import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  MapPin,
  MessageCircle,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, PageHero } from '@/components/PublicLayout';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/StatusBadges';
import { Turnstile } from '@/components/Turnstile';
import { useSiteData } from '@/hooks/useSiteData';
import { apiGet, apiPost } from '@/lib/api';
import { getSettingString } from '@/lib/content';
import { formatIstRange, formatIstDateTime } from '@/lib/time';
import type { Booking } from '@/lib/types';
import { formatDuration, formatPaise, getErrorMessage, isValidIndianMobile, normalisePhone } from '@/lib/utils';
import { buildWhatsAppUrl, toWhatsAppNumber } from '@/lib/whatsapp';
import { toast } from 'sonner';
import { QRCodeSVG } from 'qrcode.react';
import { buildUpiPaymentUrl } from '@/lib/upi';

interface StoredBooking {
  reference: string;
  phone: string;
}

function readStoredBooking(): StoredBooking | null {
  try {
    const raw = sessionStorage.getItem('ngh:last-booking');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBooking>;
    if (parsed.reference && parsed.phone) return { reference: parsed.reference, phone: parsed.phone };
  } catch {
    // ignore
  }
  return null;
}

async function fetchBooking(reference: string, phone: string): Promise<Booking> {
  const response = await apiGet<{ booking: Booking }>(
    `/api/bookings/${encodeURIComponent(reference)}?phone=${encodeURIComponent(normalisePhone(phone))}`,
  );
  return response.booking;
}

function copyText(text: string, label: string) {
  navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success(`${label} copied`))
    .catch(() => toast.error('Could not copy. Please copy it manually.'));
}

export function BookingSuccessPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: site } = useSiteData();
  const settings = site?.settings ?? {};

  const refParam = searchParams.get('ref')?.toUpperCase() ?? '';
  const [reference, setReference] = useState(refParam);
  const [phone, setPhone] = useState('');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLookup, setNeedsLookup] = useState(!refParam);

  const [token, setToken] = useState<string | null>(null);
  const [upiReference, setUpiReference] = useState('');
  const [submittingUpi, setSubmittingUpi] = useState(false);
  const [upiError, setUpiError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadBooking = useCallback(
    async (ref: string, rawPhone: string, silent = false) => {
      const cleanPhone = normalisePhone(rawPhone);
      if (!ref.trim() || !isValidIndianMobile(cleanPhone)) {
        setError('Enter your booking reference and the 10-digit mobile number used to book.');
        return;
      }
      setLoading(true);
      setError(null);
      if (!silent) setBooking(null);
      try {
        const result = await fetchBooking(ref.trim(), cleanPhone);
        setBooking(result);
        setReference(result.reference);
        setNeedsLookup(false);
        try {
          sessionStorage.setItem('ngh:last-booking', JSON.stringify({ reference: result.reference, phone: cleanPhone }));
        } catch {
          // ignore
        }
      } catch (err) {
        setError(getErrorMessage(err, 'We could not find a booking matching those details.'));
        if (!silent) setBooking(null);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Auto-load when the reference comes from the URL and the phone is remembered.
  useEffect(() => {
    if (!refParam) return;
    const stored = readStoredBooking();
    if (stored && stored.reference.toUpperCase() === refParam) {
      setPhone(stored.phone);
      void loadBooking(refParam, stored.phone);
    } else {
      setNeedsLookup(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refParam]);

  // Keep URL reference in sync with lookup.
  useEffect(() => {
    if (booking && searchParams.get('ref')?.toUpperCase() !== booking.reference) {
      const next = new URLSearchParams(searchParams);
      next.set('ref', booking.reference);
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.reference]);

  const handleLookup = (event: FormEvent) => {
    event.preventDefault();
    void loadBooking(reference, phone);
  };

  const handleRefresh = () => {
    if (!booking) return;
    void loadBooking(booking.reference, phone || booking.customer_phone || '', true);
  };

  const submitUpiReference = async (event: FormEvent) => {
    event.preventDefault();
    if (!booking) return;
    setUpiError(null);
    if (!token) {
      setUpiError('Please complete the human verification.');
      return;
    }
    if (upiReference.trim().length < 4) {
      setUpiError('Enter the UPI transaction reference (UTR) from your payment app.');
      return;
    }
    setSubmittingUpi(true);
    try {
      const response = await apiPost<{ booking: Booking }>('/api/payments/upi-reference', {
        reference: booking.reference,
        phone: normalisePhone(phone || booking.customer_phone || ''),
        upi_reference: upiReference.trim(),
        turnstile_token: token,
      });
      setBooking(response.booking);
      setUpiReference('');
      toast.success('Payment reference submitted. Our team will verify it manually.');
    } catch (err) {
      setUpiError(getErrorMessage(err));
    } finally {
      setSubmittingUpi(false);
    }
  };

  const upiId = getSettingString(settings, 'upi_id');
  const upiName = getSettingString(settings, 'upi_name', getSettingString(settings, 'business_name', 'Node Gaming Hub'));
  const address = getSettingString(settings, 'address');
  const phoneSetting = getSettingString(settings, 'phone');
  const whatsappNumber = toWhatsAppNumber(getSettingString(settings, 'whatsapp_number'));
  const businessName = getSettingString(settings, 'business_name', 'Node Gaming Hub');

  const customerWhatsAppMessage = booking
    ? `Hi ${businessName}, I have a question about my booking ${booking.reference} (${booking.zone?.name ?? 'session'} on ${formatIstDateTime(booking.starts_at)}).`
    : `Hi ${businessName}, I need help with my booking.`;
  const venueWhatsApp = whatsappNumber ? buildWhatsAppUrl(whatsappNumber, customerWhatsAppMessage) : null;

  const balanceDue = booking
    ? booking.payment_method === 'membership'
      ? 0
      : Math.max(booking.total_paise - booking.amount_paid_paise, 0)
    : 0;
  const upiHoldExpired = booking?.status === 'pending' && Boolean(
    (booking.expires_at && Date.parse(booking.expires_at) <= currentTime) ||
    Date.parse(booking.starts_at) <= currentTime,
  );
  const upiPaymentUrl = booking && upiId && balanceDue > 0 && !upiHoldExpired
    ? buildUpiPaymentUrl(upiId, upiName, balanceDue, booking.reference)
    : null;
  const upiAwaitingReview = booking?.payment_status === 'pending_verification';
  return (
    <>
      <PageHero
        title={booking?.status === 'pending' ? 'Booking request received' : booking ? 'Booking details' : 'Find your booking'}
        subtitle={
          booking?.status === 'pending'
            ? 'Your slot is on hold while staff confirm the booking. Keep your reference for check-in.'
            : booking
              ? undefined
              : 'Enter your booking reference and the mobile number you used to book.'
        }
      />

      <section className="section">
        <div className="container grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            {(!booking || needsLookup) && (
              <Card>
                <CardHeader>
                  <CardTitle>Look up a booking</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleLookup} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
                    <div className="space-y-2">
                      <Label htmlFor="lk-ref">Booking reference</Label>
                      <Input
                        id="lk-ref"
                        placeholder="NGH-XXXXXX"
                        value={reference}
                        autoCapitalize="characters"
                        onChange={(event) => setReference(event.target.value.toUpperCase())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lk-phone">Mobile number</Label>
                      <Input
                        id="lk-phone"
                        type="tel"
                        inputMode="numeric"
                        placeholder="10-digit mobile"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={loading} className="sm:mb-[1px]">
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {loading && !booking && (
              <div className="space-y-4">
                <Skeleton className="h-44" />
                <Skeleton className="h-64" />
              </div>
            )}

            {error && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Could not load booking</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {!booking && !loading && !error && (
              <EmptyState
                icon={<CalendarDays className="h-6 w-6" />}
                title="No booking loaded yet"
                description="Use the form above with the reference shown after booking and your registered mobile number."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link to="/booking">Book a new slot</Link>
                  </Button>
                }
              />
            )}

            {booking && (
              <>
                <Card className="overflow-hidden">
                  <div className="flex flex-col gap-4 border-b bg-accent p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Booking reference</p>
                      <div className="mt-1 flex items-center gap-2">
                        <p className="text-2xl font-semibold tabular-nums text-primary">{booking.reference}</p>
                        <Button
                          type="button"
                          onClick={() => copyText(booking.reference, 'Reference')}
                          size="icon"
                          variant="ghost"
                          aria-label="Copy booking reference"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={booking.status} />
                      <PaymentStatusBadge status={booking.payment_status} />
                    </div>
                  </div>

                  <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
                    <div className="space-y-4 text-sm">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">Zone & session</p>
                        <p className="mt-1 flex items-center gap-2 font-semibold">
                          <CreditCard className="h-4 w-4 text-secondary" /> {booking.zone?.name ?? 'Gaming session'}
                          {booking.duration ? ` · ${formatDuration(booking.duration.minutes)}` : ''}
                        </p>
                      </div>
                      {booking.game_title && <div>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">Game</p>
                        <p className="mt-1 font-semibold">{booking.game_title}</p>
                      </div>}
                      <div>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">When</p>
                        <p className="mt-1 flex items-center gap-2">
                          <Clock className="h-4 w-4 text-secondary" /> {formatIstRange(booking.starts_at, booking.ends_at)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">Players</p>
                        <p className="mt-1 flex items-center gap-2">
                          <Users className="h-4 w-4 text-secondary" /> {booking.players} player{booking.players > 1 ? 's' : ''}
                        </p>
                      </div>
                      {booking.resources.length > 0 && (
                        <div>
                          <p className="text-xs uppercase tracking-wider text-muted-foreground">Your equipment</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {booking.resources.map((resource) => (
                              <span key={resource.id} className="rounded-md border border-white/10 px-2 py-0.5 text-xs">
                                {resource.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-4 text-sm">
                      <div className="rounded-xl border border-white/[0.07] bg-background/40 p-4">
                        <div className="flex justify-between gap-3">
                          <span className="text-muted-foreground">{booking.extra_controllers ? 'Session' : 'Subtotal'}</span>
                          <span>{formatPaise(booking.subtotal_paise - (booking.controller_charge_paise ?? 0))}</span>
                        </div>
                        {Boolean(booking.extra_controllers) && <div className="mt-2 flex justify-between gap-3">
                          <span className="text-muted-foreground">Extra controllers × {booking.extra_controllers}</span>
                          <span>{formatPaise(booking.controller_charge_paise ?? 0)}</span>
                        </div>}
                        {booking.discount_paise > 0 && (
                          <div className="mt-2 flex justify-between gap-3 text-emerald-300">
                            <span>{booking.promotion_name ?? 'Discount'}</span>
                            <span>− {formatPaise(booking.discount_paise)}</span>
                          </div>
                        )}
                        <div className="mt-3 flex justify-between gap-3 border-t border-white/[0.08] pt-3 text-base font-semibold">
                          <span>Total</span>
                          <span>{booking.membership_deducted ? 'Membership hours' : formatPaise(booking.total_paise)}</span>
                        </div>
                        {!booking.membership_deducted && booking.amount_paid_paise > 0 && (
                          <div className="mt-2 flex justify-between gap-3 text-muted-foreground">
                            <span>Paid</span>
                            <span>{formatPaise(booking.amount_paid_paise)}</span>
                          </div>
                        )}
                        {!booking.membership_deducted && balanceDue > 0 && (
                          <div className="mt-2 flex justify-between gap-3 font-medium text-amber-200">
                            <span>Balance due</span>
                            <span>{formatPaise(balanceDue)}</span>
                          </div>
                        )}
                      </div>
                      {booking.status === 'pending' && booking.expires_at && (
                        <p className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
                          This slot is held for you until {formatIstDateTime(booking.expires_at)}. Our team will confirm
                          your booking shortly — contact us if you don’t hear back in time.
                        </p>
                      )}
                      {booking.membership_id && !booking.membership_deducted && (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Membership: {formatDuration(booking.membership_minutes)} will be deducted from your balance when
                          you check in.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] p-5 sm:p-6">
                    <Button type="button" variant="outline" size="sm" onClick={handleRefresh} disabled={loading}>
                      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh status
                    </Button>
                    {venueWhatsApp && (
                      <Button asChild variant="outline" size="sm">
                        <a href={venueWhatsApp} target="_blank" rel="noreferrer">
                          <MessageCircle className="h-4 w-4" /> Message us on WhatsApp
                        </a>
                      </Button>
                    )}
                    <Button asChild variant="ghost" size="sm">
                      <Link to="/booking">Book another slot</Link>
                    </Button>
                  </div>
                </Card>

                {/* Payment instructions */}
                {booking.membership_deducted ? (
                  <div className="surface flex items-start gap-3 p-5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    <div className="text-sm">
                      <p className="font-semibold">Paid with membership hours</p>
                      <p className="mt-1 text-muted-foreground">
                        {formatDuration(booking.membership_minutes)} has been deducted from your membership balance.
                      </p>
                    </div>
                  </div>
                ) : booking.payment_method === 'upi' && balanceDue > 0 && (booking.status === 'pending' || booking.status === 'confirmed') ? (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <CreditCard className="h-5 w-5 text-secondary" /> {upiAwaitingReview ? 'UPI payment awaiting verification' : `Pay ${formatPaise(balanceDue)} via UPI`}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {upiHoldExpired && <div role="alert" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-sm text-amber-100">
                        This booking hold has ended. Do not pay now. Refresh your booking status and contact us if you have already sent money; we will arrange a refund or a new available slot.
                      </div>}
                      {!upiAwaitingReview && !upiHoldExpired && <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                        <li>Pay exactly <strong className="text-foreground">{formatPaise(balanceDue)}</strong> using the UPI link, QR or ID below. Check the recipient name in your UPI app before paying.</li>
                        <li>Keep booking reference <strong className="text-foreground">{booking.reference}</strong> in the payment note.</li>
                        <li>Submit the UPI transaction reference (UTR) below. Our team verifies payments manually.</li>
                      </ol>}

                      {!upiAwaitingReview && upiPaymentUrl ? (
                        <div className="flex flex-wrap items-center gap-5 rounded-xl border border-white/[0.08] bg-background/40 p-4">
                          <div className="rounded-lg bg-white p-2" role="img" aria-label={`Scan UPI QR to pay ${formatPaise(balanceDue)} for ${booking.reference}`}>
                            <QRCodeSVG value={upiPaymentUrl} size={164} marginSize={1} />
                          </div>
                          <div className="min-w-0 space-y-2">
                            <p className="text-xs uppercase tracking-wider text-muted-foreground">Pay to · {upiName}</p>
                            <p className="break-all text-base font-semibold">{upiId}</p>
                            <p className="text-xs text-muted-foreground">Amount: {formatPaise(balanceDue)} · Note: {booking.reference}</p>
                            <div className="flex flex-wrap gap-2">
                              <Button asChild size="sm"><a href={upiPaymentUrl}>Open UPI app</a></Button>
                              <Button type="button" variant="outline" size="sm" onClick={() => copyText(upiId, 'UPI ID')}>
                                <Copy className="h-4 w-4" /> Copy UPI ID
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : !upiAwaitingReview && !upiHoldExpired && !upiId ? (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-sm text-amber-100">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          UPI ID is not published yet. Please pay at the venue or contact us before paying.
                        </div>
                      ) : null}

                      {booking.payment_status === 'pending_verification' ? (
                        <div className="flex items-start gap-2.5 rounded-xl border border-orange-500/25 bg-orange-500/5 p-4 text-sm text-orange-100">
                          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                          Your payment reference has been submitted and is awaiting manual verification by our team. Do not pay again.
                          Your booking is not confirmed until staff match the payment in the UPI/bank app.
                        </div>
                      ) : upiPaymentUrl ? (
                        <form onSubmit={submitUpiReference} className="space-y-3 border-t border-white/[0.06] pt-4" noValidate>
                          <div className="space-y-2">
                            <Label htmlFor="upi-ref">UPI transaction reference (UTR)</Label>
                            <Input
                              id="upi-ref"
                              placeholder="e.g. 123456789012"
                              value={upiReference}
                              onChange={(event) => setUpiReference(event.target.value)}
                            />
                          </div>
                          <Turnstile onToken={setToken} />
                          {upiError && (
                            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                              {upiError}
                            </div>
                          )}
                          <Button type="submit" disabled={submittingUpi || !token}>
                            {submittingUpi ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                            {submittingUpi ? 'Submitting…' : 'Submit payment reference'}
                          </Button>
                          <p className="text-xs text-muted-foreground">
                            Payments are never verified automatically. A team member will check the reference before your
                            booking is marked paid. If the hold expires, contact us rather than paying again.
                          </p>
                        </form>
                      ) : null}
                      {upiAwaitingReview && venueWhatsApp && <Button asChild variant="outline" size="sm">
                        <a href={buildWhatsAppUrl(whatsappNumber, `Hi ${businessName}, I submitted a UPI payment reference for booking ${booking.reference} (${formatPaise(booking.total_paise)}). Please check it in your bank/UPI app.`) ?? undefined} target="_blank" rel="noreferrer">
                          <MessageCircle className="h-4 w-4" /> Message us about this payment
                        </a>
                      </Button>}
                    </CardContent>
                  </Card>
                ) : booking.payment_method === 'pay_at_venue' && balanceDue > 0 && (booking.status === 'pending' || booking.status === 'confirmed') ? (
                  <div className="surface flex items-start gap-3 p-5 text-sm">
                    <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
                    <div>
                      <p className="font-semibold">Pay at the venue</p>
                      <p className="mt-1 text-muted-foreground">
                        Please pay {formatPaise(balanceDue)} at the desk when you arrive. We accept cash, card and UPI.
                      </p>
                    </div>
                  </div>
                ) : booking.payment_status === 'pending_verification' ? (
                  <div className="surface flex items-start gap-3 p-5 text-sm">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-orange-300" />
                    <div>
                      <p className="font-semibold">Payment awaiting verification</p>
                      <p className="mt-1 text-muted-foreground">Our team will verify your payment manually and update your booking.</p>
                    </div>
                  </div>
                ) : booking.status === 'cancelled' || booking.status === 'expired' ? (
                  <div className="surface flex items-start gap-3 p-5 text-sm">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
                    <div>
                      <p className="font-semibold">
                        This booking was {booking.status === 'expired' ? 'expired' : 'cancelled'}
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        {booking.cancelled_reason || 'The slot has been released. You can book a new time online.'}
                      </p>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          <aside className="space-y-4">
            <div className="surface p-5">
              <p className="eyebrow">Visit {businessName}</p>
              <ul className="mt-3 space-y-3 text-sm text-muted-foreground">
                <li className="flex gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                  <span>{address || 'Address is being updated. Contact us for directions.'}</span>
                </li>
                {phoneSetting && (
                  <li className="flex gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                    <a href={`tel:${phoneSetting.replace(/\s+/g, '')}`} className="hover:text-foreground">
                      {phoneSetting}
                    </a>
                  </li>
                )}
              </ul>
              <p className="mt-4 border-t border-white/[0.06] pt-4 text-xs leading-relaxed text-muted-foreground">
                Please arrive on time. Sessions start and end at the booked times. Need to change plans? Contact the hub
                with your reference as early as possible.
              </p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs">
                <Link to="/terms" className="text-secondary hover:underline">
                  Booking terms
                </Link>
                <Link to="/contact" className="text-secondary hover:underline">
                  Contact & location
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
