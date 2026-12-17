import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarDays, CheckCircle2, Clock, MapPin, Ticket, Trophy, Users, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { Turnstile } from '@/components/Turnstile';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import type { SiteEvent } from '@/lib/types';
import { formatIstDateTime, formatIstRange } from '@/lib/time';
import { eventRegistrationSchema, type EventRegistrationValues } from '@/lib/validation';
import { formatPaise, getErrorMessage } from '@/lib/utils';

function EventTypeBadge({ type }: { type: SiteEvent['event_type'] }) {
  const icon = type === 'tournament' ? <Trophy className="h-3.5 w-3.5 text-amber-300" /> : type === 'offer' ? <Zap className="h-3.5 w-3.5 text-cyan-300" /> : <CalendarDays className="h-3.5 w-3.5 text-violet-300" />;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {icon} {type}
    </span>
  );
}

export function EventsPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const [selectedEvent, setSelectedEvent] = useState<SiteEvent | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EventRegistrationValues>({
    resolver: zodResolver(eventRegistrationSchema),
    defaultValues: { name: '', phone: '', email: '', notes: '' },
  });

  const openRegistration = (event: SiteEvent) => {
    setSelectedEvent(event);
    setRegistered(false);
    setServerError(null);
    setToken(null);
    reset();
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!selectedEvent) return;
    setServerError(null);
    try {
      await apiPost('/api/events/register', {
        event_id: selectedEvent.id,
        name: values.name,
        phone: values.phone,
        email: values.email ?? '',
        notes: values.notes ?? '',
        turnstile_token: token ?? '',
      });
      setRegistered(true);
      reset();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  });

  const events = data?.events ?? [];
  const now = Date.now();
  const upcoming = events.filter((event) => new Date(event.starts_at).getTime() >= now - 60 * 60 * 1000);
  const past = events.filter((event) => new Date(event.starts_at).getTime() < now - 60 * 60 * 1000).reverse();

  const renderEventCard = (event: SiteEvent, isPast = false) => {
    const canRegister = !isPast && event.registration_open && event.status === 'published';
    return (
      <article key={event.id} id={event.slug} className="surface flex flex-col overflow-hidden scroll-mt-24">
        {event.image_url && (
          <div className="aspect-[16/8] w-full overflow-hidden bg-white/[0.03]">
            <img src={event.image_url} alt={event.title} loading="lazy" className="h-full w-full object-cover" />
          </div>
        )}
        <div className="flex flex-1 flex-col p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <EventTypeBadge type={event.event_type} />
            <span className="rounded-full bg-white/[0.04] px-3 py-1 text-xs font-semibold text-foreground">
              {event.entry_fee_paise === 0 ? 'Free entry' : `${formatPaise(event.entry_fee_paise)} entry`}
            </span>
          </div>
          <h2 className="mt-4 font-display text-xl font-bold">{event.title}</h2>
          {event.summary && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{event.summary}</p>}
          {event.description && (
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground/90">{event.description}</p>
          )}

          <div className="mt-5 space-y-2 text-sm text-muted-foreground">
            <p className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
              {event.ends_at ? formatIstRange(event.starts_at, event.ends_at) : formatIstDateTime(event.starts_at)}
            </p>
            {event.venue_info && (
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-secondary" /> {event.venue_info}
              </p>
            )}
            {event.capacity && (
              <p className="flex items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-secondary" /> Limited to {event.capacity} players
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
            {canRegister ? (
              <>
                <span className="text-xs text-muted-foreground">Registration open</span>
                <Button size="sm" onClick={() => openRegistration(event)}>
                  <Ticket className="h-4 w-4" /> Register
                </Button>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">{isPast ? 'This event has ended' : 'Registration closed'}</span>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <PageHero
        eyebrow="Events & tournaments"
        title="Compete, squad up, win"
        subtitle="Tournament nights, community meetups and special offers at the hub. Register online and our team will confirm your spot."
      />

      <section className="section">
        <div className="container">
          {isLoading && (
            <div className="grid gap-5 md:grid-cols-2">
              <Skeleton className="h-80" />
              <Skeleton className="h-80" />
            </div>
          )}
          {isError && <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />}
          {!isLoading && !isError && upcoming.length === 0 && (
            <EmptyState
              icon={<Trophy className="h-6 w-6" />}
              title="No upcoming events right now"
              description="New tournaments and community nights are announced regularly. Check back soon or ask at the desk."
            />
          )}
          {upcoming.length > 0 && (
            <>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold">Upcoming</h2>
                <span className="text-sm text-muted-foreground">{upcoming.length} event{upcoming.length > 1 ? 's' : ''}</span>
              </div>
              <div className="mt-6 grid gap-5 md:grid-cols-2">{upcoming.map((event) => renderEventCard(event))}</div>
            </>
          )}

          {past.length > 0 && (
            <div className="mt-16">
              <h2 className="font-display text-xl font-bold text-muted-foreground">Past events</h2>
              <div className="mt-5 grid gap-5 opacity-75 md:grid-cols-2">{past.map((event) => renderEventCard(event, true))}</div>
            </div>
          )}
        </div>
      </section>

      <Dialog
        open={Boolean(selectedEvent)}
        onOpenChange={(open) => {
          if (!open) setSelectedEvent(null);
        }}
      >
        <DialogContent>
          {selectedEvent && (
            <>
              <DialogHeader>
                <DialogTitle>{registered ? 'You’re on the list!' : `Register for ${selectedEvent.title}`}</DialogTitle>
                <DialogDescription>
                  {registered
                    ? 'Our team will contact you on your mobile number with confirmation and event details.'
                    : `${formatIstDateTime(selectedEvent.starts_at)}${selectedEvent.venue_info ? ` · ${selectedEvent.venue_info}` : ''}`}
                </DialogDescription>
              </DialogHeader>

              {registered ? (
                <div className="flex flex-col items-start gap-4">
                  <div className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-sm text-emerald-100">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    Your registration has been received. Keep an eye on your messages from the hub.
                  </div>
                  <DialogFooter className="w-full">
                    <Button type="button" onClick={() => setSelectedEvent(null)}>
                      Done
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <form onSubmit={onSubmit} className="space-y-4" noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="ev-name">Your name</Label>
                      <Input id="ev-name" autoComplete="name" {...register('name')} aria-invalid={Boolean(errors.name)} />
                      {errors.name && <p className="text-xs text-rose-300">{errors.name.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ev-phone">Mobile number</Label>
                      <Input id="ev-phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile" {...register('phone')} aria-invalid={Boolean(errors.phone)} />
                      {errors.phone && <p className="text-xs text-rose-300">{errors.phone.message}</p>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ev-email">Email (optional)</Label>
                    <Input id="ev-email" type="email" autoComplete="email" {...register('email')} aria-invalid={Boolean(errors.email)} />
                    {errors.email && <p className="text-xs text-rose-300">{errors.email.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ev-notes">Notes (optional)</Label>
                    <Textarea id="ev-notes" rows={2} placeholder="Team name, questions, etc." {...register('notes')} />
                  </div>
                  <Turnstile onToken={setToken} />
                  {serverError && (
                    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                      {serverError}
                    </div>
                  )}
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setSelectedEvent(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isSubmitting || !token}>
                      {isSubmitting ? 'Registering…' : 'Register'}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
