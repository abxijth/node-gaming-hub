import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/ui/card';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { Turnstile } from '@/components/Turnstile';
import { ZoneIcon, zonePlayerLabel } from '@/components/ZoneCard';
import { useSiteData } from '@/hooks/useSiteData';
import { gameDurations, useGames } from '@/lib/games';
import { apiPost, ApiClientError } from '@/lib/api';
import { getSettingNumber, getSettingString } from '@/lib/content';
import { dateKeyToDisplay, formatIstTime, upcomingDateKeys } from '@/lib/time';
import type { AvailabilityResponse, Booking, Quote, Zone } from '@/lib/types';
import { bookingDetailsSchema, type BookingDetailsValues } from '@/lib/validation';
import { cn, formatDuration, formatPaise, getErrorMessage } from '@/lib/utils';
import { toast } from 'sonner';

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `bk_${crypto.randomUUID()}`;
  }
  return `bk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function BookingSummary({
  zone,
  players,
  durationMinutes,
  dateKey,
  slotLabel,
  gameTitle,
  extraControllers,
}: {
  zone: Zone | null;
  players: number;
  durationMinutes: number | null;
  dateKey: string | null;
  slotLabel: string | null;
  gameTitle: string | null;
  extraControllers: number;
}) {
  return (
    <Card className="p-5">
      <h2 className="text-3xl font-semibold">Your session</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">Setup</dt>
          <dd className="text-right font-medium">{zone ? zone.name : 'Not selected'}</dd>
        </div>
        {gameTitle && <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Game</dt><dd className="text-right font-medium">{gameTitle}</dd>
        </div>}
        {extraControllers > 0 && <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Extra controllers</dt><dd className="font-medium">{extraControllers}</dd>
        </div>}
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">Players</dt>
          <dd className="text-right font-medium">{players}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">Session</dt>
          <dd className="text-right font-medium">{durationMinutes ? formatDuration(durationMinutes) : 'Not selected'}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">Date</dt>
          <dd className="text-right font-medium">{dateKey ? dateKeyToDisplay(dateKey).full : 'Not selected'}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">Start time</dt>
          <dd className="text-right font-medium">{slotLabel ?? 'Not selected'}</dd>
        </div>
      </dl>
      <p className="mt-5 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
        We hold the setup for a limited time while staff confirm your reservation.
      </p>
    </Card>
  );
}

export function BookingPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const catalogue = useGames();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const zones = useMemo(
    () => (data?.zones ?? []).filter((item) => item.resources?.length && item.durations?.length),
    [data],
  );
  const presetSlug = searchParams.get('zone');

  const [zoneId, setZoneId] = useState<string>('');
  const [gameId, setGameId] = useState(() => searchParams.get('game') ?? '');
  const [players, setPlayers] = useState<number | null>(null);
  const [durationId, setDurationId] = useState<string>('');
  const [dateKey, setDateKey] = useState<string>('');
  const [startsAt, setStartsAt] = useState<string>('');
  const [token, setToken] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());

  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const extraControllers = zone?.slug === 'console-lounge' && players === 2 ? 1 : 0;
  const games = (catalogue.data ?? []).filter((game) => game.zone_id === zoneId && game.status === 'available');
  const game = games.find((item) => item.id === gameId) ?? null;
  const unavailableGame = Boolean(gameId && !game && !catalogue.isPending);
  const durations = useMemo(() => gameId && !game ? [] : gameDurations(zone, game), [zone, game, gameId]);
  const duration = durations.find((d) => d.id === durationId) ?? null;
  const maxAdvanceDays = getSettingNumber(data?.settings ?? {}, 'max_advance_days', 14);
  const dateKeys = useMemo(() => upcomingDateKeys(Math.min(Math.max(maxAdvanceDays, 1), 31)), [maxAdvanceDays]);

  // Preselect zone from ?zone=slug and sensible defaults.
  useEffect(() => {
    if (!zones.length) return;
    if (!zones.some((item) => item.id === zoneId)) {
      const fromParam = presetSlug ? zones.find((z) => z.slug === presetSlug) : null;
      const initial = fromParam ?? zones[0];
      setZoneId(initial.id);
    }
  }, [zones, presetSlug, zoneId]);

  useEffect(() => {
    if (!zone) return;
    setPlayers((current) => {
      if (current !== null && current >= zone.min_players && current <= zone.max_players) return current;
      return zone.min_players;
    });
    setDurationId((current) => (durations.some((d) => d.id === current) ? current : (durations[0]?.id ?? '')));
  }, [zone, durations]);

  useEffect(() => {
    if (!dateKey && dateKeys.length) setDateKey(dateKeys[0]);
  }, [dateKeys, dateKey]);

  const availabilityQuery = useQuery({
    queryKey: ['availability', zoneId, dateKey, duration?.minutes, players],
    enabled: Boolean(zoneId && dateKey && duration && players),
    queryFn: async () => {
      const response = await apiPost<{ availability: AvailabilityResponse }>('/api/availability', {
        zone_id: zoneId,
        date: dateKey,
        duration_minutes: duration!.minutes,
        players: players!,
      });
      return response.availability;
    },
    staleTime: 15_000,
    retry: 1,
  });

  // Clear chosen time if the selection that produced it changes.
  useEffect(() => {
    setStartsAt('');
  }, [zoneId, players, gameId, durationId, dateKey]);

  useEffect(() => {
    if (zone) {
      const next = new URLSearchParams(searchParams);
      if (next.get('zone') !== zone.slug) {
        next.set('zone', zone.slug);
        setSearchParams(next, { replace: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone?.slug]);

  const quoteQuery = useQuery({
    queryKey: ['quote', zoneId, durationId, players, startsAt, gameId, extraControllers],
    enabled: Boolean(zoneId && duration && players && startsAt),
    queryFn: async () => {
      const response = await apiPost<{ quote: Quote }>('/api/quote', {
        zone_id: zoneId,
        duration_id: durationId,
        players: players!,
        starts_at: startsAt,
        game_id: game?.id ?? null,
        extra_controllers: extraControllers,
      });
      return response.quote;
    },
    retry: false,
  });
  const quoteError = quoteQuery.error ? getErrorMessage(quoteQuery.error) : null;

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<BookingDetailsValues>({
    resolver: zodResolver(bookingDetailsSchema),
    defaultValues: {
      name: '',
      phone: '',
      email: '',
      payment_method: 'pay_at_venue',
      sms_opt_in: false,
      membership_code: '',
      customer_notes: '',
    },
  });

  const paymentMethod = watch('payment_method');
  const membershipCode = extraControllers ? '' : watch('membership_code');

  const createBooking = useMutation({
    mutationFn: async (values: BookingDetailsValues) => {
      const response = await apiPost<{ booking: Booking }>('/api/bookings', {
        zone_id: zoneId,
        duration_id: durationId,
        players: players!,
        starts_at: startsAt,
        game_id: game?.id ?? null,
        extra_controllers: extraControllers,
        expected_total_paise: quoteQuery.data?.total_paise,
        name: values.name,
        phone: values.phone,
        email: values.email ?? '',
        payment_method: values.payment_method,
        sms_opt_in: values.sms_opt_in,
        membership_code: extraControllers ? '' : values.membership_code ?? '',
        customer_notes: values.customer_notes ?? '',
        idempotency_key: idempotencyKeyRef.current,
        turnstile_token: token ?? '',
      });
      return response.booking;
    },
    onSuccess: (booking, values) => {
      try {
        sessionStorage.setItem(
          'ngh:last-booking',
          JSON.stringify({ reference: booking.reference, phone: values.phone }),
        );
      } catch {
        // Storage may be unavailable in private mode; success page offers lookup.
      }
      navigate(`/booking/success?ref=${encodeURIComponent(booking.reference)}`);
    },
    onError: (err) => {
      const code = err instanceof ApiClientError ? err.code : null;
      setSubmitErrorCode(code);
      setServerError(getErrorMessage(err));
      if (code === 'PRICE_CHANGED') void quoteQuery.refetch();
      if (code === 'SLOT_UNAVAILABLE') {
        setStartsAt('');
        void availabilityQuery.refetch();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        toast.error('That slot was just taken. Please choose another time.');
      }
    },
  });

  const onSubmit = handleSubmit(
    (values) => {
      setServerError(null);
      if (!startsAt) {
        toast.error('Please choose an available start time.');
        return;
      }
      if (quoteError || !quoteQuery.data || quoteQuery.isFetching) {
        setServerError(quoteError ?? 'Please wait for the current price before booking.');
        return;
      }
      if (!token) {
        setError('root', { message: 'Please complete the human verification.' });
        setServerError('Please complete the human verification before booking.');
        return;
      }
      if (values.payment_method === 'upi' && !membershipCode?.trim()) {
        const upiId = getSettingString(data?.settings ?? {}, 'upi_id');
        if (!upiId) {
          setServerError('UPI payment is not configured yet. Please choose pay at venue or contact us.');
          return;
        }
      }
      createBooking.mutate(values);
    },
    () => {
      toast.error('Please fix the highlighted fields.');
    },
  );

  const selectedSlot = availabilityQuery.data?.slots.find((slot) => slot.starts_at === startsAt) ?? null;
  const quote = quoteQuery.data ?? null;

  if (isLoading) {
    return (
      <>
        <PageHero title="Book a session" />
        <div className="container grid gap-6 py-10 lg:grid-cols-[1fr_320px]">
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-72" />
        </div>
      </>
    );
  }

  if (isError || !data) {
    return (
      <div className="container py-20">
        <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />
      </div>
    );
  }

  if (!zones.length) {
    return (
      <>
        <PageHero title="Book a session" />
        <div className="container py-12">
          <EmptyState
            icon={<CalendarDays className="h-6 w-6" />}
            title="Online booking is being set up"
            description="Contact the lounge to ask about sessions and rates."
            action={<Button asChild><Link to="/contact">Contact us</Link></Button>}
          />
        </div>
      </>
    );
  }

  const availability = availabilityQuery.data;
  const step = startsAt ? 3 : 'pending';

  return (
    <>
      <PageHero
        title="Book a session"
        subtitle="Choose a setup and an available time. You don’t need an account."
      />

      <section className="section pt-8">
        <div className="container grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            {/* Step 1: zone, players, duration */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/15 text-xs font-bold text-violet-200 ring-1 ring-primary/25">
                  1
                </span>
                <h2 className="font-display text-lg font-semibold">Choose zone & session</h2>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {zones.map((item) => {
                  const selected = item.id === zoneId;
                  return (
                    <Button
                      key={item.id}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (item.id === zoneId) return;
                        setZoneId(item.id);
                        setGameId('');
                        const next = new URLSearchParams(searchParams);
                        next.set('zone', item.slug);
                        next.delete('game');
                        setSearchParams(next, { replace: true });
                      }}
                      aria-pressed={selected}
                      className={cn(
                         'h-auto flex-col items-start gap-2 whitespace-normal p-4 text-left',
                         selected && 'border-primary bg-accent hover:bg-accent',
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="grid size-9 place-items-center rounded-md bg-accent text-primary">
                          <ZoneIcon slug={item.slug} className="h-4 w-4" />
                        </span>
                        {selected && <CheckCircle2 className="h-4 w-4 text-violet-300" />}
                      </div>
                      <span className="text-sm font-semibold text-foreground">{item.name}</span>
                      <span className="text-xs text-muted-foreground">{zonePlayerLabel(item)}</span>
                    </Button>
                  );
                })}
              </div>

              {zone && (zone.slug === 'console-lounge' || games.length > 0 || gameId) && <div className="mt-5 space-y-2">
                <Label htmlFor="bk-game">Game</Label>
                <select id="bk-game" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={gameId} onChange={(event) => {
                    setGameId(event.target.value);
                    const next = new URLSearchParams(searchParams);
                    if (event.target.value) next.set('game', event.target.value);
                    else next.delete('game');
                    setSearchParams(next, { replace: true });
                  }}>
                  <option value="">Pick a game at the venue</option>
                  {gameId && !game && <option value={gameId} disabled>{unavailableGame ? 'Selected game unavailable' : 'Loading game…'}</option>}
                  {games.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
                {unavailableGame && <p role="status" className="text-sm text-muted-foreground">Choose a different game or pick one at the venue.</p>}
                <p className="text-xs text-muted-foreground">Games with special rates must be selected when you book.</p>
              </div>}

              {zone && (
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  {zone.min_players !== zone.max_players && <div className="space-y-2">
                    <Label>Players</Label>
                    <div className="flex h-11 items-center justify-between rounded-xl border border-white/10 bg-background/60 px-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Fewer players"
                        disabled={(players ?? zone.min_players) <= zone.min_players}
                        onClick={() => setPlayers((p) => Math.max(zone.min_players, (p ?? zone.min_players) - 1))}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <span className="inline-flex items-center gap-2 text-sm font-semibold">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        {players ?? zone.min_players} player{(players ?? zone.min_players) > 1 ? 's' : ''}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="More players"
                        disabled={(players ?? zone.min_players) >= zone.max_players}
                        onClick={() => setPlayers((p) => Math.min(zone.max_players, (p ?? zone.min_players) + 1))}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{zonePlayerLabel(zone)} for {zone.name}.</p>
                  </div>}

                  <div className="space-y-2">
                    <Label>Session length</Label>
                    <div className="flex flex-wrap gap-2">
                      {durations.length ? (
                        durations.map((item) => {
                          const selected = item.id === durationId;
                          return (
                            <Button
                              key={item.id}
                              type="button"
                              variant="outline"
                              onClick={() => setDurationId(item.id)}
                              aria-pressed={selected}
                              className={cn(
                                'h-auto flex-col items-start gap-0.5 px-3 py-2 text-left',
                                selected && 'border-primary bg-accent text-accent-foreground',
                              )}
                            >
                              <span className="block font-medium">{item.label || formatDuration(item.minutes)}</span>
                              <span className="block text-xs opacity-80">{formatPaise(item.price_paise)} / person</span>
                            </Button>
                          );
                        })
                      ) : (
                        <p className="text-sm text-muted-foreground">Session lengths are being updated.</p>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {zone.players_per_resource > 1
                        ? `One station seats up to ${zone.players_per_resource} players.`
                        : 'Each player gets their own station.'}
                    </p>
                  </div>
                </div>
              )}
              {zone?.slug === 'console-lounge' && <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
                {extraControllers ? 'One extra controller added automatically' : 'Two players share one station and use an extra controller'}
                {' · '}{formatPaise(zone.extra_controller_paise ?? 0)} per session.
              </p>}
            </Card>

            {/* Step 2: date & time */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/15 text-xs font-bold text-violet-200 ring-1 ring-primary/25">
                  2
                </span>
                <h2 className="font-display text-lg font-semibold">Pick a date & start time</h2>
              </div>

              <div className="mt-5 -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
                {dateKeys.map((key) => {
                  const display = dateKeyToDisplay(key);
                  const selected = key === dateKey;
                  return (
                    <Button
                      key={key}
                      type="button"
                      variant="outline"
                      onClick={() => setDateKey(key)}
                      aria-pressed={selected}
                      aria-label={display.full}
                      className={cn(
                        'h-auto min-w-[68px] flex-col gap-0.5 px-3 py-2',
                        selected && 'border-primary bg-accent text-accent-foreground',
                      )}
                    >
                      <span className="text-[11px] uppercase tracking-wider opacity-75">{display.weekday}</span>
                      <span className="text-lg font-semibold leading-tight">{display.day}</span>
                      <span className="text-[11px] uppercase tracking-wider opacity-75">{display.month}</span>
                    </Button>
                  );
                })}
              </div>

              <div className="mt-4">
                {!duration || !players ? (
                  <p className="text-sm text-muted-foreground">Choose your zone and session length to see times.</p>
                ) : availabilityQuery.isLoading ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                    {Array.from({ length: 10 }).map((_, index) => (
                      <Skeleton key={index} className="h-11" />
                    ))}
                  </div>
                ) : availabilityQuery.isError ? (
                  <div className="flex flex-col items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-100">
                    <p className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4" />
                      {getErrorMessage(availabilityQuery.error, 'Could not load available times.')}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => availabilityQuery.refetch()}>
                      Try again
                    </Button>
                  </div>
                ) : availability?.closed ? (
                  <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-sm text-muted-foreground">
                    We are closed on this day. Please choose another date.
                  </p>
                ) : availability && availability.slots.length === 0 ? (
                  <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-sm text-muted-foreground">
                    {availability.reason || 'No start times match this session length on this date.'}
                  </p>
                ) : availability ? (
                  <>
                    {availability.reason && (
                      <p className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-2.5 text-sm text-amber-100">
                        {availability.reason}
                      </p>
                    )}
                    <div role="group" aria-label="Start times" className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-4 lg:grid-cols-5">
                      {availability.slots.map((slot) => {
                        const selected = slot.starts_at === startsAt;
                        return (
                          <Button
                            key={slot.starts_at}
                            type="button"
                            variant={selected ? 'default' : 'outline'}
                            disabled={!slot.available}
                            onClick={() => setStartsAt(slot.starts_at)}
                            aria-pressed={selected}
                            className="px-2 disabled:line-through"
                          >
                            {formatIstTime(slot.starts_at)}
                          </Button>
                        );
                      })}
                    </div>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" /> Times shown in IST. Unavailable times are already booked or
                      outside opening hours.
                    </p>
                  </>
                ) : null}
              </div>
            </Card>

            {/* Step 3: details */}
            <div className={cn('surface p-5 sm:p-6', !startsAt && 'opacity-60')}>
              <div className="flex items-center gap-3">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/15 text-xs font-bold text-violet-200 ring-1 ring-primary/25">
                  3
                </span>
                <h2 className="font-display text-lg font-semibold">Your details & payment</h2>
              </div>

              {!startsAt ? (
                <p className="mt-4 text-sm text-muted-foreground">Select an available start time above to continue.</p>
              ) : (
                <form onSubmit={onSubmit} className="mt-5 space-y-5" noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="bk-name">Full name</Label>
                      <Input id="bk-name" autoComplete="name" disabled={step !== 3} {...register('name')} aria-invalid={Boolean(errors.name)} />
                      {errors.name && <p className="text-xs text-rose-300">{errors.name.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="bk-phone">Mobile number</Label>
                      <Input
                        id="bk-phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        placeholder="10-digit mobile"
                        disabled={step !== 3}
                        {...register('phone')}
                        aria-invalid={Boolean(errors.phone)}
                      />
                      {errors.phone && <p className="text-xs text-rose-300">{errors.phone.message}</p>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bk-email">Email (optional)</Label>
                    <Input id="bk-email" type="email" autoComplete="email" disabled={step !== 3} {...register('email')} aria-invalid={Boolean(errors.email)} />
                    {errors.email && <p className="text-xs text-rose-300">{errors.email.message}</p>}
                  </div>

                  {extraControllers ? <p className="text-xs text-muted-foreground">
                    Membership codes can be used for solo bookings. For two players, choose a payment method below.
                  </p> : <div className="space-y-2">
                    <Label htmlFor="bk-member">Membership code (optional)</Label>
                    <Input
                      id="bk-member"
                      placeholder="e.g. NGH-XXXXXX"
                      autoCapitalize="characters"
                      disabled={step !== 3}
                      {...register('membership_code')}
                      aria-invalid={Boolean(errors.membership_code)}
                    />
                    {errors.membership_code && <p className="text-xs text-rose-300">{errors.membership_code.message}</p>}
                    <p className="text-xs text-muted-foreground">
                      Have prepaid hours? Enter your member code and use the same mobile number registered with your
                      membership. Session minutes are deducted when you check in.
                    </p>
                  </div>}

                  {!membershipCode?.trim() && (
                    <div className="space-y-2">
                      <Label>How would you like to pay?</Label>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {[
                          { value: 'pay_at_venue', title: 'Pay at venue', body: 'Pay at the desk when you arrive.' },
                          ...(getSettingString(data.settings, 'upi_id').trim()
                            ? [{ value: 'upi', title: 'Pay via UPI', body: 'Pay directly and submit your UTR for manual verification.' }]
                            : []),
                        ].map((option) => {
                          const selected = paymentMethod === option.value;
                          return (
                            <label
                              key={option.value}
                              className={cn(
                                'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors',
                                selected ? 'border-primary/60 bg-primary/10' : 'border-white/10 bg-white/[0.02] hover:border-white/20',
                              )}
                            >
                              <input
                                type="radio"
                                value={option.value}
                                disabled={step !== 3}
                                {...register('payment_method')}
                                className="mt-1 accent-violet-500"
                              />
                              <span>
                                <span className="block font-medium text-foreground">{option.title}</span>
                                <span className="mt-0.5 block text-xs text-muted-foreground">{option.body}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {membershipCode?.trim() && (
                    <div className="flex items-start gap-2.5 rounded-md border bg-accent p-3.5 text-sm text-accent-foreground">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                      We&apos;ll validate your member code with your mobile number. If valid, this session is settled using
                      membership hours (no cash payment due now).
                    </div>
                  )}

                  {!membershipCode?.trim() && (
                    <label className="flex items-start gap-3 text-sm text-muted-foreground">
                      <input type="checkbox" className="mt-1 accent-violet-500" disabled={step !== 3} {...register('sms_opt_in')} />
                      <span>Send my booking reference and payment instructions by SMS to the mobile number above, if SMS is enabled.
                        This is optional; the booking details are always shown on the next page. SMS delivery is not guaranteed.</span>
                    </label>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="bk-notes">Notes for the team (optional)</Label>
                    <Textarea
                      id="bk-notes"
                      rows={2}
                      placeholder="Any special requests, birthday, accessibility needs…"
                      disabled={step !== 3}
                      {...register('customer_notes')}
                      aria-invalid={Boolean(errors.customer_notes)}
                    />
                    {errors.customer_notes && <p className="text-xs text-rose-300">{errors.customer_notes.message}</p>}
                  </div>

                  {/* Quote */}
                  <div className="rounded-2xl border border-white/[0.08] bg-background/40 p-4">
                    {quoteQuery.isLoading ? (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Calculating your price…
                      </div>
                    ) : quoteError ? (
                      <p className="text-sm text-rose-300">{quoteError}</p>
                    ) : quote ? (
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between gap-3">
                          <span className="text-muted-foreground">
                            {formatDuration(quote.duration_minutes)} · {formatPaise(quote.unit_price_paise)} × {quote.players} {quote.players === 1 ? 'player' : 'players'}
                          </span>
                          <span>{formatPaise(quote.subtotal_paise - (quote.controller_charge_paise ?? 0))}</span>
                        </div>
                        {extraControllers > 0 && <div className="flex justify-between gap-2">
                          <span>Extra controller</span>
                          <span>{formatPaise(quote.controller_charge_paise ?? 0)}</span>
                        </div>}
                        {quote.discount_paise > 0 && (
                          <div className="flex justify-between gap-3 text-emerald-300">
                            <span className="inline-flex items-center gap-1">
                              <Sparkles className="h-3.5 w-3.5" /> {quote.promotion_name ?? 'Offer applied'}
                            </span>
                            <span>− {formatPaise(quote.discount_paise)}</span>
                          </div>
                        )}
                        <div className="flex justify-between gap-3 border-t border-white/[0.08] pt-2 text-base font-semibold">
                          <span>Total</span>
                          <span>{formatPaise(quote.total_paise)}</span>
                        </div>
                        {membershipCode?.trim() && (
                          <p className="text-xs text-muted-foreground">
                            Membership hours are deducted at check-in; the cash total becomes payable only if the member
                            code is not applied by our team.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <Turnstile onToken={setToken} />

                  {(serverError || errors.root?.message) && (
                    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                      {serverError || errors.root?.message}
                      {submitErrorCode === 'SLOT_UNAVAILABLE' && (
                        <span className="mt-1 block text-xs text-rose-100/80">Pick a new time in step 2.</span>
                      )}
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full sm:w-auto"
                     disabled={createBooking.isPending || quoteQuery.isFetching || !quoteQuery.data || Boolean(quoteError) || !token}
                  >
                    {createBooking.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Reserving your slot…
                      </>
                    ) : (
                      <>
                        Reserve my slot <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                  <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                    By booking you agree to our{' '}
                    <Link to="/terms" className="underline hover:text-foreground">
                      booking terms
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" className="underline hover:text-foreground">
                      privacy policy
                    </Link>
                    . Prices are calculated securely on our server.
                  </p>
                </form>
              )}
            </div>

            <div>
              <Button asChild variant="ghost" size="sm">
                <Link to="/zones">
                  <ArrowLeft className="h-4 w-4" /> Compare zones & equipment
                </Link>
              </Button>
            </div>
          </div>

          <aside className="lg:sticky lg:top-20">
            <BookingSummary
              zone={zone}
              players={players ?? 0}
              durationMinutes={duration?.minutes ?? null}
              gameTitle={game?.title ?? null}
              extraControllers={extraControllers}
              dateKey={dateKey || null}
              slotLabel={selectedSlot ? formatIstTime(selectedSlot.starts_at) : null}
            />
            {quote && (
              <div className="surface mt-4 p-5">
                <div className="flex items-center gap-2 text-secondary">
                  <CreditCard className="h-4 w-4" />
                  <p className="eyebrow">Estimated total</p>
                </div>
                <p className="mt-2 font-display text-3xl font-bold">{formatPaise(quote.total_paise)}</p>
                {quote.discount_paise > 0 && (
                  <p className="mt-1 text-xs text-emerald-300">
                    You save {formatPaise(quote.discount_paise)} with {quote.promotion_name}.
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      </section>
    </>
  );
}
