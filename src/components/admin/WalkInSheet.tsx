import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError, isoToIstInput, istInputToIso, rpc } from '@/lib/admin';
import { gameDurations, useGames } from '@/lib/games';
import { formatIstRange } from '@/lib/time';
import { formatDuration, formatPaise } from '@/lib/utils';
import type { Booking, Quote } from '@/lib/types';

interface DeskQuote extends Quote {
  due_paise: number;
  ends_at: string;
  membership_minutes: number;
  available_stations: number;
}

export function WalkInSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const site = useSiteData();
  const catalogue = useGames();
  const client = useQueryClient();
  const zones = (site.data?.zones ?? []).filter((zone) => zone.durations?.length && zone.resources?.length);
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [gameId, setGameId] = useState('');
  const [durationId, setDurationId] = useState('');
  const [players, setPlayers] = useState(1);
  const [timing, setTiming] = useState<'now' | 'later'>('now');
  const [timeInput, setTimeInput] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [checkoutKey] = useState(() => crypto.randomUUID());
  const zone = zones.find((item) => item.id === zoneId);
  const extraControllers = zone?.slug === 'console-lounge' && players === 2 ? 1 : 0;
  const games = (catalogue.data ?? []).filter((game) => game.zone_id === zoneId && game.status === 'available');
  const game = games.find((item) => item.id === gameId);
  const durations = gameId && !game ? [] : gameDurations(zone, game);
  const duration = durations.find((entry) => entry.id === durationId);

  const quote = useQuery({
    queryKey: ['reception-quote', checkoutKey, zoneId, durationId, players, startsAt, code.trim(), phone.trim(), gameId, extraControllers],
    enabled: step === 3 && Boolean(startsAt),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: () => rpc<DeskQuote>('admin_quote_walk_in', {
      p_zone_id: zoneId, p_duration_id: durationId, p_players: players, p_starts_at: startsAt,
      p_membership_code: code.trim() || null, p_phone: phone.trim() || null,
      p_game_id: game?.id ?? null, p_extra_controllers: extraControllers,
    }),
  });

  const checkout = useMutation({
    mutationFn: () => rpc<Booking>('admin_checkout_walk_in', {
      p_payload: {
        zone_id: zoneId, duration_id: durationId, players, starts_at: startsAt,
        game_id: game?.id ?? null, extra_controllers: extraControllers,
        name: name.trim(), phone: phone.trim(), membership_code: code.trim(),
        customer_notes: notes.trim(), payment_method: method, payment_reference: reference.trim(), payment_confirmed: confirmed,
      },
      p_checkout_key: checkoutKey, p_expected_due_paise: quote.data?.due_paise,
      p_start_now: timing === 'now',
    }),
    onSuccess: () => {
      for (const key of ['admin-dashboard', 'admin-bookings', 'admin-payments', 'admin-collections', 'admin-calendar', 'admin-customers', 'admin-memberships']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  function requestQuote() {
    setConfirmed(false);
    checkout.reset();
    setStartsAt(timing === 'now' ? new Date().toISOString() : istInputToIso(timeInput));
    if (timing === 'later' && step === 3) void quote.refetch();
    setStep(3);
  }

  const booking = checkout.data;
  const canReview = Boolean(duration && Number.isInteger(players) && players >= (zone?.min_players ?? 1) &&
    players <= (zone?.max_players ?? 0) && (timing === 'now' || timeInput));
  const availability = quote.data;
  const sufficientStations = availability && availability.available_stations >= availability.unit_count;
  const canCheckout = availability && sufficientStations && !quote.isError && !quote.isFetching &&
    (availability.due_paise === 0 || confirmed || (timing === 'later' && method === 'pay_at_venue'));

  return (
    <Sheet open={open} onOpenChange={(value) => { if (!checkout.isPending) onOpenChange(value); }}>
      <SheetContent className="admin-workspace flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-6 py-5 text-left">
          <SheetTitle>{booking ? (timing === 'now' ? 'Session started' : 'Session reserved') : 'New walk-in'}</SheetTitle>
          <SheetDescription>
            {booking ? `Reference ${booking.reference}` : `Step ${step} of 3 · ${['Customer', 'Session', 'Payment'][step - 1]}`}
          </SheetDescription>
        </SheetHeader>
        {booking ? (
          <div className="flex-1 space-y-4 px-6 py-5">
            <div>
              <p className="font-medium">{booking.customer_name}</p>
              <p className="text-sm text-muted-foreground">{formatIstRange(booking.starts_at, booking.ends_at)}</p>
              {booking.game_title && <p className="text-sm">{booking.game_title}</p>}
            </div>
            <div className="border-y py-3">
              <p className="text-sm text-muted-foreground">{timing === 'now' ? 'Send customer to' : 'Reserved stations'}</p>
              <ul className="mt-1 text-sm font-medium">{booking.resources.map((item) => <li key={item.id}>{item.name} · {item.code}</li>)}</ul>
            </div>
            <p className="text-sm">
              {booking.payment_method === 'membership'
                ? timing === 'now' ? 'Membership time used at check-in.' : 'Membership time will be used at check-in.'
                : booking.balance_paise > 0 ? `${formatPaise(booking.balance_paise)} due on arrival`
                  : `${formatPaise(booking.amount_paid_paise)} collected`}
            </p>
          </div>
        ) : (
          <form id="walk-in-form" className="flex-1 space-y-5 px-6 py-5" onSubmit={(event) => {
            event.preventDefault();
            if (step === 1) setStep(2);
            else if (step === 2 && canReview) requestQuote();
            else if (step === 3 && canCheckout && !checkout.isPending) checkout.mutate();
          }}>
            {step === 1 && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="desk-name">Customer name</Label>
                  <Input id="desk-name" autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="desk-phone">Mobile number {code.trim() ? '' : '(optional)'}</Label>
                  <Input id="desk-phone" type="tel" inputMode="tel" required={Boolean(code.trim())}
                    value={phone} onChange={(event) => setPhone(event.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="desk-member">Membership code (optional)</Label>
                  <Input id="desk-member" value={code} onChange={(event) => setCode(event.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="desk-notes">Booking notes (optional)</Label>
                  <Textarea id="desk-notes" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
                </div>
              </>
            )}
            {step === 2 && (
              <>
                {site.isPending && <p role="status" className="text-sm text-muted-foreground">Loading the setups…</p>}
                {site.isError && <Alert variant="destructive"><AlertDescription>{friendlyError(site.error)}
                  <Button variant="outline" size="sm" className="ml-3" onClick={() => void site.refetch()}>Retry</Button>
                </AlertDescription></Alert>}
                {site.isSuccess && !zones.length && <Alert><AlertDescription>No setup has an active station and session rate.</AlertDescription></Alert>}
                <div className="grid gap-2">
                  <Label htmlFor="desk-experience">Experience</Label>
                  <Select value={zoneId} onValueChange={(id) => {
                    const selected = zones.find((item) => item.id === id);
                    setZoneId(id);
                    setGameId('');
                    setDurationId(gameDurations(selected)[0]?.id ?? '');
                    setPlayers(selected?.min_players ?? 1);
                  }}>
                    <SelectTrigger id="desk-experience"><SelectValue placeholder="Choose a setup" /></SelectTrigger>
                    <SelectContent>{zones.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {zone && (games.length > 0 || gameId) && <div className="grid gap-2">
                  <Label htmlFor="desk-game">Game</Label>
                  <Select value={gameId || 'standard'} onValueChange={(id) => {
                    const selected = games.find((item) => item.id === id);
                    setGameId(selected?.id ?? '');
                    setDurationId(gameDurations(zone, selected)[0]?.id ?? '');
                  }}>
                    <SelectTrigger id="desk-game"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="standard">Pick a game at the venue</SelectItem>
                      {games.map((item) => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>}
                {zone && (
                  <div className={zone.min_players === zone.max_players ? 'grid gap-3' : 'grid grid-cols-[1fr_7rem] gap-3'}>
                    <div className="grid gap-2">
                      <Label htmlFor="desk-duration">Duration</Label>
                      <Select value={durationId} onValueChange={setDurationId}>
                        <SelectTrigger id="desk-duration"><SelectValue /></SelectTrigger>
                        <SelectContent>{durations.map((entry) => <SelectItem key={entry.id} value={entry.id}>{formatDuration(entry.minutes)}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    {zone.min_players !== zone.max_players && <div className="grid gap-2">
                      <Label htmlFor="desk-players">Players</Label>
                      <Input id="desk-players" type="number" min={zone.min_players} max={zone.max_players} required
                        value={players || ''} onChange={(event) => setPlayers(Number(event.target.value))} />
                    </div>}
                  </div>
                )}
                {extraControllers > 0 && <p className="text-sm text-muted-foreground">
                  Two players share one station. One extra controller is added for {formatPaise(zone?.extra_controller_paise ?? 0)}.
                </p>}
                <div className="grid gap-2">
                  <Label htmlFor="desk-timing">Timing</Label>
                  <Select value={timing} onValueChange={(value) => {
                    setTiming(value === 'later' ? 'later' : 'now');
                    if (value === 'now' && method === 'pay_at_venue') setMethod('cash');
                    if (value === 'later' && !timeInput) setTimeInput(isoToIstInput(new Date(Date.now() + 30 * 60_000).toISOString()));
                  }}>
                    <SelectTrigger id="desk-timing"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="now">Start now</SelectItem><SelectItem value="later">Reserve for later</SelectItem></SelectContent>
                  </Select>
                </div>
                {timing === 'later' && <div className="grid gap-2">
                  <Label htmlFor="desk-time">Start time (IST)</Label>
                  <Input id="desk-time" type="datetime-local" required value={timeInput} onChange={(event) => setTimeInput(event.target.value)} />
                </div>}
              </>
            )}
            {step === 3 && (
              <>
                {quote.isFetching && <p role="status" className="text-sm text-muted-foreground">Checking the rate and station availability…</p>}
                {quote.isError && <Alert variant="destructive"><AlertDescription>{friendlyError(quote.error)}</AlertDescription></Alert>}
                {availability && !quote.isError && (
                  <>
                    <div className="space-y-2 border-b pb-4">
                      <p className="font-medium">{zone?.name} · {formatDuration(duration?.minutes ?? 0)}</p>
                      {game && <p className="text-sm">{game.title}</p>}
                      <p className="text-sm text-muted-foreground">{formatIstRange(startsAt, availability.ends_at)}</p>
                      <p className="text-sm text-muted-foreground">{availability.available_stations} available · {availability.unit_count} needed</p>
                    </div>
                    {!sufficientStations && <Alert variant="destructive"><AlertDescription>Not enough stations are free for this session. Choose another time or setup.</AlertDescription></Alert>}
                    {sufficientStations && (
                      <>
                        <div className="flex items-baseline justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium">{method === 'pay_at_venue' && availability.due_paise > 0 ? 'Due on arrival' : 'Amount to collect'}</p>
                             {availability.discount_paise > 0 && <p className="text-xs text-muted-foreground">{formatPaise(availability.discount_paise)} discount applied</p>}
                             {availability.membership_minutes === 0 && <p className="text-xs text-muted-foreground">
                               {formatPaise(availability.unit_price_paise)} × {availability.players} {availability.players === 1 ? 'player' : 'players'}
                               {extraControllers > 0 && ` + ${formatPaise(availability.controller_charge_paise ?? 0)} for the extra controller`}
                             </p>}
                          </div>
                          <strong className="text-2xl font-semibold">{formatPaise(availability.due_paise)}</strong>
                        </div>
                        {availability.membership_minutes > 0 && <p className="text-sm">{availability.membership_minutes} membership minutes at check-in.</p>}
                        {availability.due_paise > 0 && (
                          <>
                            <div className="grid gap-2">
                              <Label htmlFor="desk-method">Payment method</Label>
                              <Select value={method} onValueChange={(value) => { setMethod(value); setReference(''); setConfirmed(false); }}>
                                <SelectTrigger id="desk-method"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="cash">Cash</SelectItem><SelectItem value="card">Card</SelectItem><SelectItem value="upi">UPI</SelectItem>
                                  {timing === 'later' && <SelectItem value="pay_at_venue">Pay on arrival</SelectItem>}
                                </SelectContent>
                              </Select>
                            </div>
                            {(method === 'card' || method === 'upi') && <div className="grid gap-2">
                              <Label htmlFor="desk-reference">Payment reference (optional)</Label>
                              <Input id="desk-reference" value={reference} onChange={(event) => setReference(event.target.value)} />
                            </div>}
                            {method !== 'pay_at_venue' && <div className="flex items-center gap-2 border-t pt-4">
                              <Checkbox id="desk-paid" checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} />
                              <Label htmlFor="desk-paid">I received {formatPaise(availability.due_paise)}{method === 'upi' ? ' and checked the UPI receipt' : ''}</Label>
                            </div>}
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
                {checkout.isError && <Alert variant="destructive"><AlertDescription>{friendlyError(checkout.error)}</AlertDescription></Alert>}
                {(quote.isError || checkout.isError || (availability && !sufficientStations)) && (
                  <Button type="button" size="sm" variant="outline" onClick={requestQuote}>Refresh quote</Button>
                )}
              </>
            )}
          </form>
        )}
        <SheetFooter className="border-t px-6 py-4">
          {booking ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Done</Button>
              <Button asChild><Link to="/admin" onClick={() => onOpenChange(false)}>Back to reception</Link></Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={checkout.isPending} onClick={() => {
                if (step === 1) onOpenChange(false);
                else { setConfirmed(false); checkout.reset(); setStep(step - 1); }
              }}>{step === 1 ? 'Cancel' : 'Back'}</Button>
              <Button form="walk-in-form" type="submit"
                disabled={(step === 1 && !name.trim()) || (step === 2 && !canReview) || (step === 3 && (!canCheckout || checkout.isPending))}>
                {step === 1 ? 'Choose session' : step === 2 ? 'Review payment' : checkout.isPending
                  ? 'Assigning station…' : timing === 'now' ? 'Assign & start' : 'Reserve station'}
              </Button>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
