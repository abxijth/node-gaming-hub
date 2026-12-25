import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { ZoneIcon, zonePlayerLabel } from '@/components/ZoneCard';
import { SetupWalkthrough } from '@/components/VenueMedia';
import { useSiteData } from '@/hooks/useSiteData';
import { gameDurations } from '@/lib/games';
import { getSettingString } from '@/lib/content';
import { setupPhoto } from '@/lib/venueMedia';
import { formatDuration, formatPaise } from '@/lib/utils';

export function ZonesPage() {
  const { data, isPending, isError, error, refetch } = useSiteData();
  const zones = data?.zones ?? [];

  return (
    <>
      <PageHero title="Our setups" subtitle="PlayStation and sim racing. Session prices are per person." />
      <section className="section container">
        {isPending ? (
          <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading setups">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        ) : isError ? (
          <DataErrorState message={error.message} onRetry={() => void refetch()} />
        ) : !zones.length ? (
          <EmptyState title="No setups listed" description="Contact the lounge for availability." action={<Button asChild><Link to="/contact">Contact us</Link></Button>} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {zones.map((zone) => {
              const rates = gameDurations(zone);
              const setupCount = zone.resources?.length ?? 0;
              const scene = zone.slug === 'sim-racing' ? 'racing' : 'playstation';
              return (
                <Card key={zone.id} id={zone.slug} className="flex min-w-0 scroll-mt-24 flex-col">
                  <CardHeader>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="grid size-11 place-items-center rounded-md bg-accent text-primary"><ZoneIcon slug={zone.slug} className="size-5" /></span>
                      <Badge variant="outline">{setupCount} {setupCount === 1 ? 'setup' : 'setups'}</Badge>
                    </div>
                    <h2 className="text-4xl font-semibold">{zone.name}</h2>
                    <CardDescription>{zone.tagline}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 space-y-4">
                    <SetupWalkthrough scene={scene} title={zone.name} photoUrl={setupPhoto(zone.slug, zone.image_url)}
                      videoUrl={getSettingString(data?.settings ?? {}, `${zone.slug}_walkthrough_url`)} />
                    <p className="text-sm text-muted-foreground">{zonePlayerLabel(zone)} · {zone.equipment}</p>
                    {rates.length ? (
                      <dl className="divide-y border-y">
                        {rates.map((rate) => (
                          <div key={rate.id} className="flex justify-between gap-4 py-3 text-sm">
                            <dt>{rate.label || formatDuration(rate.minutes)}</dt>
                            <dd className="font-semibold tabular-nums">{formatPaise(rate.price_paise)}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : <p className="text-sm text-muted-foreground">Contact the lounge for sessions and rates.</p>}
                    {zone.slug === 'console-lounge' && <p className="text-sm text-muted-foreground">
                      Standard rates. See the <Link to="/games" className="text-primary underline">games catalogue</Link> for title-specific prices.
                      {` Two-player sessions add an extra controller for ${formatPaise(zone.extra_controller_paise ?? 0)}.`}
                    </p>}
                  </CardContent>
                  <CardFooter>
                    {rates.length && setupCount ? (
                      <Button asChild><Link to={`/booking?zone=${zone.slug}`}>Book {zone.name} <ArrowUpRight aria-hidden="true" /></Link></Button>
                    ) : (
                      <Button variant="outline" asChild><Link to="/contact">Ask about {zone.name}</Link></Button>
                    )}
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
