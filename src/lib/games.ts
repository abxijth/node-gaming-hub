import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Zone } from '@/lib/types';

export interface Game {
  id: string;
  zone_id: string;
  title: string;
  description: string;
  cover_url: string | null;
  cover_attribution: CoverAttribution | null;
  wikidata_id: string | null;
  igdb_id: number | null;
  status: 'draft' | 'coming_soon' | 'available';
  rates_paise: Record<string, number> | null;
}

export interface GameSuggestion {
  id: string;
  name: string;
  description: string;
}

export interface CoverAttribution {
  title: string;
  creator: string;
  license: string;
  license_url: string | null;
  source_url: string;
}

export interface GameArtwork {
  url: string;
  attribution: CoverAttribution;
}

export function useGames(owner = false) {
  return useQuery({
    queryKey: ['games', owner],
    queryFn: async () => {
      const query = supabase.from('games').select('*').order('title');
      const { data, error } = await (owner ? query : query.neq('status', 'draft'));
      if (error) throw error;
      return data as Game[];
    },
  });
}

export function gameDurations(zone: Zone | null | undefined, game?: Game | null) {
  return (zone?.durations ?? []).flatMap((duration) => {
    const price = game?.rates_paise?.[duration.minutes];
    if (game?.rates_paise) return price === undefined ? [] : [{ ...duration, price_paise: price }];
    return duration.is_standard === false ? [] : [duration];
  });
}
