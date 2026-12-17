import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  Gamepad2,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, OpenStatusPill } from '@/components/PublicLayout';
import { ZoneCard } from '@/components/ZoneCard';
import { useSiteData } from '@/hooks/useSiteData';
import { getFaq, getHero, getHomeContent, getSettingString } from '@/lib/content';
import { formatHoursFromMinutes, formatPaise } from '@/lib/utils';
import { formatIstDateTime, openingHoursSummary } from '@/lib/time';
import { toWhatsAppNumber } from '@/lib/whatsapp';

function SectionIntro({
  eyebrow,
  title,
  subtitle,
  align = 'left',
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  align?: 'left' | 'center';
}) {
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-3 text-base leading-relaxed text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

function HeroVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-md lg:block" aria-hidden="true">
      <div className="relative aspect-square overflow-hidden rounded-[2rem] border border-white/[0.07] bg-card/60">
        <div className="absolute inset-0 grid-lines opacity-60" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,hsl(258_90%_60%/0.22),transparent_60%)]" />
        <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full">
          <circle cx="200" cy="200" r="150" fill="none" stroke="hsl(258 90% 70% / 0.22)" strokeWidth="1.5" />
          <circle cx="200" cy="200" r="112" fill="none" stroke="hsl(189 94% 55% / 0.28)" strokeWidth="1.5" strokeDasharray="6 10" />
          <circle cx="200" cy="200" r="74" fill="none" stroke="hsl(330 80% 65% / 0.22)" strokeWidth="1.5" />
          <circle cx="200" cy="50" r="5" fill="hsl(189 94% 60%)" />
          <circle cx="312" cy="200" r="4" fill="hsl(258 90% 70%)" />
          <circle cx="128" cy="272" r="4" fill="hsl(330 85% 68%)" />
        </svg>
        <div className="absolute left-1/2 top-1/2 grid h-28 w-28 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-3xl border border-violet-400/30 bg-gradient-to-br from-violet-600/40 to-cyan-500/20 shadow-[0_0_60px_-10px_hsl(258_90%_60%/0.6)]">
          <Gamepad2 className="h-12 w-12 text-violet-100" />
        </div>
        <div className="absolute left-5 top-5 rounded-xl border border-white/10 bg-background/80 px-3 py-2 text-xs">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Live status</p>
          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Real-time equipment availability
          </p>
        </div>
        <div className="absolute bottom-5 right-5 rounded-xl border border-white/10 bg-background/80 px-3 py-2 text-xs">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Booked by</p>
          <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" /> Individual equipment
          </p>
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();

  if (isLoading) {
    return (
      <div className="container space-y-10 py-16">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="space-y-5">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-20 w-full max-w-md" />
            <Skeleton className="h-24 w-full max-w-lg" />
            <Skeleton className="h-12 w-64" />
          </div>
          <Skeleton className="hidden aspect-square w-full max-w-md rounded-[2rem] lg:block" />
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container py-20">
        <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />
      </div>
    );
  }

  const { settings, content, zones, plans, promotions, events, openingHours } = data;
  const hero = getHero(content);
  const home = getHomeContent(content);
  const faq = getFaq(content);
  const businessName = getSettingString(settings, 'business_name', 'Node Gaming Hub');
  const whatsapp = toWhatsAppNumber(getSettingString(settings, 'whatsapp_number'));
  const totalStations = zones.reduce((sum, zone) => sum + (zone.resources?.length ?? 0), 0);
  const hourRows = openingHoursSummary(openingHours);
  const upcomingEvents = events
    .filter((event) => new Date(event.starts_at).getTime() >= Date.now() - 60 * 60 * 1000)
    .slice(0, 3);
  const activePromotions = promotions.slice(0, 3);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" aria-hidden="true" />
        <div className="container relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="eyebrow">{hero.eyebrow}</span>
              {openingHours.length > 0 && <OpenStatusPill openingHours={openingHours} />}
            </div>
            <h1 className="mt-5 font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-[4.2rem]">
              <span className="block text-foreground">{hero.title_line1}</span>
              <span className="mt-1 block bg-gradient-to-r from-violet-300 via-violet-400 to-cyan-300 bg-clip-text text-transparent">
                {hero.title_line2}
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">{hero.subtitle}</p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/booking">
                  {hero.primary_cta} <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/membership">{hero.secondary_cta}</Link>
              </Button>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {hero.highlights.map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-secondary" /> {item}
                </span>
              ))}
            </div>
          </div>

          <HeroVisual />
        </div>
      </section>

      {/* Quick facts */}
      <section className="border-y border-white/[0.06] bg-black/20">
        <div className="container grid grid-cols-2 divide-white/[0.06] py-6 sm:grid-cols-4 sm:divide-x">
          <div className="px-2 py-2 sm:px-6">
            <p className="font-display text-2xl font-bold text-foreground">{zones.length}</p>
            <p className="mt-0.5 text-xs uppercase tracking-wider text-muted-foreground">Gaming zones</p>
          </div>
          <div className="px-2 py-2 sm:px-6">
            <p className="font-display text-2xl font-bold text-foreground">{totalStations}</p>
            <p className="mt-0.5 text-xs uppercase tracking-wider text-muted-foreground">Play stations</p>
          </div>
          <div className="px-2 py-2 sm:px-6">
            <p className="font-display text-2xl font-bold text-foreground">{plans.length}</p>
            <p className="mt-0.5 text-xs uppercase tracking-wider text-muted-foreground">Membership plans</p>
          </div>
          <div className="px-2 py-2 sm:px-6">
            <p className="font-display text-2xl font-bold text-foreground">Guest booking</p>
            <p className="mt-0.5 text-xs uppercase tracking-wider text-muted-foreground">No account needed</p>
          </div>
        </div>
      </section>

      {/* Zones */}
      <section className="section">
        <div className="container">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <SectionIntro eyebrow={home.zones_eyebrow} title={home.zones_title} subtitle={home.zones_subtitle} />
            <Button asChild variant="outline" className="w-fit shrink-0">
              <Link to="/zones">
                Compare zones <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
          {zones.length ? (
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {zones.map((zone, index) => (
                <ZoneCard key={zone.id} zone={zone} index={index} />
              ))}
            </div>
          ) : (
            <p className="mt-10 text-sm text-muted-foreground">Zone information is being updated. Please check back soon.</p>
          )}
        </div>
      </section>

      {/* How it works */}
      <section className="section border-y border-white/[0.06] bg-black/20">
        <div className="container">
          <SectionIntro eyebrow={home.how_eyebrow} title={home.how_title} align="center" />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {home.how_steps.map((step, index) => (
              <div key={`${step.title}-${index}`} className="surface p-6">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 font-display text-sm font-bold text-violet-200 ring-1 ring-primary/25">
                    {index + 1}
                  </span>
                  <h3 className="text-base font-semibold">{step.title}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Promotions & hours */}
      {(activePromotions.length > 0 || hourRows.length > 0) && (
        <section className="section">
          <div className="container grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="surface p-6 sm:p-8">
              <div className="flex items-center gap-2 text-secondary">
                <Sparkles className="h-4 w-4" />
                <p className="eyebrow">Offers & perks</p>
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">More play for your squad</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Offers are applied automatically when you book an eligible session. Only the best applicable offer is applied.
              </p>
              {activePromotions.length > 0 ? (
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {activePromotions.map((promo) => (
                    <div key={promo.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{promo.name}</h3>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                          {promo.discount_type === 'percent'
                            ? `${promo.discount_value}% off`
                            : `${formatPaise(promo.discount_value)} off`}
                        </span>
                      </div>
                      {promo.description && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{promo.description}</p>}
                      {promo.start_minute !== null && promo.end_minute !== null && promo.days_of_week?.length ? (
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="h-3 w-3" /> Selected days · specific hours
                        </p>
                      ) : promo.min_players > 1 ? (
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Users className="h-3 w-3" /> {promo.min_players}+ players
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-sm text-muted-foreground">No active offers right now. Ask the desk about memberships for the best value.</p>
              )}
            </div>

            <div className="surface p-6 sm:p-8">
              <div className="flex items-center gap-2 text-secondary">
                <Clock className="h-4 w-4" />
                <p className="eyebrow">Opening hours</p>
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">Open late, every day</h2>
              <dl className="mt-6 space-y-3">
                {hourRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3 text-sm last:border-0 last:pb-0">
                    <dt className="text-muted-foreground">{row.label}</dt>
                    <dd className="text-right font-medium text-foreground">{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                Holiday timings and maintenance closures are updated by the hub and always reflected when you choose a slot.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Memberships */}
      {plans.length > 0 && (
        <section className="section border-y border-white/[0.06] bg-black/20">
          <div className="container">
            <SectionIntro eyebrow={home.membership_eyebrow} title={home.membership_title} subtitle={home.membership_subtitle} align="center" />
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`relative flex flex-col rounded-2xl border bg-card/80 p-6 ${
                    plan.is_popular ? 'border-primary/50 shadow-[0_0_40px_-18px_hsl(258_90%_60%/0.7)]' : 'border-white/[0.07]'
                  }`}
                >
                  {plan.is_popular && (
                    <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-white">
                      Most popular
                    </span>
                  )}
                  <h3 className="font-display text-lg font-semibold">{plan.name}</h3>
                  {plan.description && <p className="mt-1.5 text-sm text-muted-foreground">{plan.description}</p>}
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="font-display text-4xl font-bold">{formatPaise(plan.price_paise)}</span>
                    <span className="text-sm text-muted-foreground">/ {plan.validity_days} days</span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-secondary">{formatHoursFromMinutes(plan.minutes)} of gaming</p>
                  <ul className="mt-5 flex-1 space-y-2 text-sm text-muted-foreground">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" /> {feature}
                      </li>
                    ))}
                  </ul>
                  <Button asChild className="mt-6" variant={plan.is_popular ? 'default' : 'outline'}>
                    <Link to={`/membership?plan=${plan.slug}`}>Get {plan.name}</Link>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Events */}
      <section className="section">
        <div className="container">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <SectionIntro eyebrow={home.events_eyebrow} title={home.events_title} subtitle={home.events_subtitle} />
            <Button asChild variant="outline" className="w-fit shrink-0">
              <Link to="/events">
                All events <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
          {upcomingEvents.length > 0 ? (
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {upcomingEvents.map((event) => (
                <Link
                  key={event.id}
                  to={`/events#${event.slug}`}
                  className="surface group flex flex-col p-6 transition-colors hover:border-white/15"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      {event.event_type === 'tournament' ? <Trophy className="h-3 w-3 text-amber-300" /> : <Zap className="h-3 w-3 text-cyan-300" />}
                      {event.event_type}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {event.entry_fee_paise === 0 ? 'Free entry' : formatPaise(event.entry_fee_paise)}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold transition-colors group-hover:text-violet-200">{event.title}</h3>
                  <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{event.summary}</p>
                  <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-secondary">
                    <CalendarCheck className="h-3.5 w-3.5" /> {formatIstDateTime(event.starts_at)}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="surface mt-10 flex flex-col items-center gap-2 px-6 py-10 text-center">
              <Trophy className="h-7 w-7 text-muted-foreground" />
              <p className="font-medium">No upcoming events announced yet</p>
              <p className="max-w-md text-sm text-muted-foreground">
                Follow {businessName} updates or ask at the desk about the next tournament night.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* FAQ */}
      <section className="section border-t border-white/[0.06] bg-black/20">
        <div className="container grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionIntro eyebrow={home.faq_eyebrow} title={home.faq_title} />
          <div className="space-y-3">
            {faq.map((item) => (
              <details key={item.question} className="group rounded-2xl border border-white/[0.07] bg-card/60 px-5 py-4 open:border-white/15">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-foreground marker:hidden">
                  {item.question}
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="section">
        <div className="container">
          <div className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-violet-600/20 via-card to-cyan-500/10 px-6 py-12 text-center sm:px-12">
            <div className="pointer-events-none absolute inset-0 grid-lines opacity-30" aria-hidden="true" />
            <div className="relative">
              <p className="eyebrow">Your next session</p>
              <h2 className="mx-auto mt-3 max-w-2xl font-display text-3xl font-bold sm:text-4xl">{home.cta_title}</h2>
              <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">{home.cta_subtitle}</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg">
                  <Link to="/booking">
                    Book a slot <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                {whatsapp && (
                  <Button asChild size="lg" variant="outline">
                    <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">
                      Chat on WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
