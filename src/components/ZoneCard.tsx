import { Gamepad2, Timer } from 'lucide-react';
import type { Zone } from '@/lib/types';

export function ZoneIcon({ slug, className }: { slug: string; className?: string }) {
  if (slug.includes('racing')) return <Timer className={className} aria-hidden="true" />;
  return <Gamepad2 className={className} aria-hidden="true" />;
}

export function zonePlayerLabel(zone: Zone): string {
  if (zone.min_players === zone.max_players) {
    return `${zone.min_players} player${zone.min_players === 1 ? '' : 's'}`;
  }
  return `${zone.min_players}–${zone.max_players} players`;
}
