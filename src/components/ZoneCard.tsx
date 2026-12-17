import { Link } from 'react-router-dom';
import { ArrowRight, Gamepad2, Glasses, Monitor, Users } from 'lucide-react';
import type { Accent, Zone } from '@/lib/types';
import { cn, formatDuration, formatPaise } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export const ACCENT_STYLES: Record<Accent, { text: string; bg: string; border: string; chip: string; bar: string }> = {
  violet: {
    text: 'text-violet-300',
    bg: 'bg-violet-500/10',
    border: 'border-violet-500/25',
    chip: 'bg-violet-500/10 text-violet-200 border-violet-500/20',
    bar: 'from-violet-500 to-violet-400',
  },
  cyan: {
    text: 'text-cyan-300',
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/25',
    chip: 'bg-cyan-500/10 text-cyan-200 border-cyan-500/20',
    bar: 'from-cyan-500 to-cyan-300',
  },
  magenta: {
    text: 'text-pink-300',
    bg: 'bg-pink-500/10',
    border: 'border-pink-500/25',
    chip: 'bg-pink-500/10 text-pink-200 border-pink-500/20',
    bar: 'from-pink-500 to-fuchsia-400',
  },
  lime: {
    text: 'text-lime-300',
    bg: 'bg-lime-500/10',
    border: 'border-lime-500/25',
    chip: 'bg-lime-500/10 text-lime-200 border-lime-500/20',
    bar: 'from-lime-500 to-lime-300',
  },
};

export function ZoneIcon({ slug, className }: { slug: string; className?: string }) {
  if (slug.includes('console')) return <Gamepad2 className={className} />;
  if (slug.includes('vr')) return <Glasses className={className} />;
  return <Monitor className={className} />;
}

export function zoneStartingPrice(zone: Zone): string {
  const durations = zone.durations ?? [];
  if (!durations.length) return 'Pricing at venue';
  const min = durations.reduce((best, d) => (d.price_paise < best.price_paise ? d : best), durations[0]);
  return `${formatPaise(min.price_paise)} / ${formatDuration(min.minutes)}`;
}

export function zonePlayerLabel(zone: Zone): string {
  if (zone.min_players === zone.max_players) {
    return `${zone.min_players} player${zone.min_players > 1 ? 's' : ''}`;
  }
  return `${zone.min_players}–${zone.max_players} players`;
}

export function ZoneCard({ zone, index }: { zone: Zone; index?: number }) {
  const accent = ACCENT_STYLES[zone.accent] ?? ACCENT_STYLES.violet;
  const features = zone.features.slice(0, 3);
  const resourceCount = zone.resources?.length ?? 0;
  const durationLabel = zone.durations?.length
    ? zone.durations.map((d) => formatDuration(d.minutes)).join(' / ')
    : null;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-card/80 transition-colors hover:border-white/15">
      <div className={cn('h-1 w-full bg-gradient-to-r opacity-80', accent.bar)} />
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-start justify-between gap-3">
          <div className={cn('grid h-11 w-11 place-items-center rounded-xl border', accent.bg, accent.border, accent.text)}>
            <ZoneIcon slug={zone.slug} className="h-5 w-5" />
          </div>
          {typeof index === 'number' && (
            <span className="font-display text-sm font-semibold tracking-widest text-muted-foreground/50">
              {String(index + 1).padStart(2, '0')}
            </span>
          )}
        </div>

        <h3 className="mt-5 text-xl font-semibold text-foreground">{zone.name}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{zone.tagline}</p>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium', accent.chip)}>
            <Users className="h-3 w-3" /> {zonePlayerLabel(zone)}
          </span>
          <span className="rounded-full border border-white/10 px-2.5 py-1 text-muted-foreground">
            From <strong className="font-semibold text-foreground">{zoneStartingPrice(zone)}</strong>
          </span>
        </div>

        {features.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
            {features.map((feature) => (
              <li key={feature} className="flex items-start gap-2">
                <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', accent.text, accent.bg)} />
                {feature}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-xs text-muted-foreground">
          <span>
            {resourceCount > 0 ? `${resourceCount} station${resourceCount > 1 ? 's' : ''}` : 'Stations coming soon'}
            {durationLabel ? ` · ${durationLabel}` : ''}
          </span>
          <Link
            to={`/booking?zone=${zone.slug}`}
            className={cn('inline-flex items-center gap-1 font-semibold transition-colors hover:text-foreground', accent.text)}
          >
            Book <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function ZoneBookButton({ zone }: { zone: Zone }) {
  return (
    <Button asChild>
      <Link to={`/booking?zone=${zone.slug}`}>Book {zone.name}</Link>
    </Button>
  );
}
