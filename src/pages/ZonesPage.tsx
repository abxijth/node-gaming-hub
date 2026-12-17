import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, Monitor, Users, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { ACCENT_STYLES, ZoneIcon, zonePlayerLabel } from '@/components/ZoneCard';
import { useSiteData } from '@/hooks/useSiteData';
import { formatDuration, formatPaise } from '@/lib/utils';

export function ZonesPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();

  return (
    <>
      <PageHero
        eyebrow="Zones & equipment"
        title="Pick your battlefield"
        subtitle="Every zone is built around real, individually tracked equipment. When you book, we reserve specific stations for your session — not a vague capacity count."
      />

      <section className="section">
        <div className="container">
          {isLoading && (
            <div className="space-y-6">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          )}
          {isError && (
            <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />
          )}
          {!isLoading && !isError && data && data.zones.length === 0 && (
            <EmptyState icon={<Monitor className="h-6 w-6" />} title="Zones are being updated" description="Please check back soon or contact the hub for current setups." />
          )}
          {!isLoading && !isError && data && data.zones.length > 0 && (
            <div className="space-y-8">
              {data.zones.map((zone) => {
                const accent = ACCENT_STYLES[zone.accent] ?? ACCENT_STYLES.violet;
                const durations = zone.durations ?? [];
                const resources = zone.resources ?? [];
                return (
                  <article key={zone.id} id={zone.slug} className="surface overflow-hidden">
                    <div className={`h-1 w-full bg-gradient-to-r ${accent.bar}`} />
                    <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.25fr_0.75fr]">
                      <div>
                        <div className="flex items-center gap-3">
                          <div className={`grid h-12 w-12 place-items-center rounded-2xl border ${accent.bg} ${accent.border} ${accent.text}`}>
                            <ZoneIcon slug={zone.slug} className="h-6 w-6" />
                          </div>
                          <div>
                            <h2 className="font-display text-2xl font-bold">{zone.name}</h2>
                            <p className="text-sm text-muted-foreground">{zone.tagline}</p>
                          </div>
                        </div>

                        {zone.description && <p className="mt-5 leading-relaxed text-muted-foreground">{zone.description}</p>}

                        {zone.equipment && (
                          <div className="mt-5 flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                            <Wrench className={`mt-0.5 h-4 w-4 shrink-0 ${accent.text}`} />
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Equipment</p>
                              <p className="mt-1 text-sm text-foreground/90">{zone.equipment}</p>
                            </div>
                          </div>
                        )}

                        {zone.features.length > 0 && (
                          <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                            {zone.features.map((feature) => (
                              <li key={feature} className="flex items-start gap-2 text-sm text-muted-foreground">
                                <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${accent.text}`} /> {feature}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1">
                            <Users className="h-3.5 w-3.5" /> {zonePlayerLabel(zone)}
                          </span>
                          {zone.players_per_resource > 1 ? (
                            <span className="rounded-full border border-white/10 px-3 py-1">
                              Up to {zone.players_per_resource} players share one station
                            </span>
                          ) : (
                            <span className="rounded-full border border-white/10 px-3 py-1">One station per player</span>
                          )}
                          <span className="rounded-full border border-white/10 px-3 py-1">
                            {resources.length} station{resources.length === 1 ? '' : 's'} available
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col rounded-2xl border border-white/[0.07] bg-background/40 p-5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sessions & pricing</p>
                        <div className="mt-3 space-y-2">
                          {durations.length > 0 ? (
                            durations.map((duration) => (
                              <div key={duration.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-sm">
                                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                  <Clock className="h-3.5 w-3.5" /> {duration.label || formatDuration(duration.minutes)}
                                </span>
                                <span className="font-semibold text-foreground">{formatPaise(duration.price_paise)}</span>
                              </div>
                            ))
                          ) : (
                            <p className="text-sm text-muted-foreground">Session pricing is being updated.</p>
                          )}
                        </div>
                        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                          Prices are per station for the selected session. Applicable offers are applied automatically at checkout.
                        </p>

                        {resources.length > 0 && (
                          <div className="mt-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Stations</p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {resources.map((resource) => (
                                <span key={resource.id} className="rounded-md border border-white/10 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                                  {resource.code}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <Button asChild className="mt-auto w-full pt-0 py-2.5" size="lg">
                          <Link to={`/booking?zone=${zone.slug}`} className="mt-5">
                            Book {zone.name} <ArrowRight className="h-4 w-4" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
