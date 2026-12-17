import { useQuery } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { settingsMapFromRows } from '@/lib/content';
import type {
  ContentMap,
  GalleryItem,
  OpeningHourRow,
  Plan,
  Promotion,
  SettingsMap,
  SiteEvent,
  Zone,
  ZoneDuration,
  Resource,
} from '@/lib/types';

export interface SiteData {
  settings: SettingsMap;
  content: ContentMap;
  zones: Zone[];
  plans: Plan[];
  promotions: Promotion[];
  events: SiteEvent[];
  gallery: GalleryItem[];
  openingHours: OpeningHourRow[];
}

export async function fetchSiteData(): Promise<SiteData> {
  if (!isSupabaseConfigured) {
    throw new Error('The website is not connected to its backend yet. Please check the Supabase environment configuration.');
  }

  const [
    settingsRes,
    contentRes,
    zonesRes,
    durationsRes,
    resourcesRes,
    plansRes,
    promotionsRes,
    eventsRes,
    galleryRes,
    hoursRes,
  ] = await Promise.all([
      supabase.from('settings').select('key, value'),
      supabase.from('site_content').select('key, value'),
      supabase.from('zones').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('zone_durations').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('resources').select('id, zone_id, code, name').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('plans').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('promotions').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase
        .from('events')
        .select('*')
        .eq('status', 'published')
        .order('starts_at', { ascending: true }),
      supabase
        .from('gallery_items')
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('opening_hours').select('*').order('day_of_week', { ascending: true }),
    ]);

  const firstError = [
    settingsRes.error,
    contentRes.error,
    zonesRes.error,
    durationsRes.error,
    resourcesRes.error,
    plansRes.error,
    promotionsRes.error,
    eventsRes.error,
    galleryRes.error,
    hoursRes.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(firstError.message || 'Could not load website data.');
  }

  const settings = settingsMapFromRows((settingsRes.data ?? []) as { key: string; value: unknown }[]);
  const content: ContentMap = {};
  for (const row of (contentRes.data ?? []) as { key: string; value: unknown }[]) {
    content[row.key] = row.value;
  }

  const durations = (durationsRes.data ?? []) as ZoneDuration[];
  const resources = (resourcesRes.data ?? []) as Pick<Resource, 'id' | 'zone_id' | 'code' | 'name'>[];

  const zones = ((zonesRes.data ?? []) as Zone[]).map((zone) => ({
    ...zone,
    features: Array.isArray(zone.features) ? zone.features : [],
    durations: durations.filter((d) => d.zone_id === zone.id),
    resources: resources.filter((r) => r.zone_id === zone.id),
  }));

  return {
    settings,
    content,
    zones,
    plans: (plansRes.data ?? []) as Plan[],
    promotions: ((promotionsRes.data ?? []) as Promotion[]).map((promo) => ({
      ...promo,
      days_of_week: Array.isArray(promo.days_of_week)
        ? promo.days_of_week.map((day) => Number(day))
        : promo.days_of_week,
    })),
    events: (eventsRes.data ?? []) as SiteEvent[],
    gallery: (galleryRes.data ?? []) as GalleryItem[],
    openingHours: (hoursRes.data ?? []) as OpeningHourRow[],
  };
}

export function useSiteData() {
  return useQuery({
    queryKey: ['site-data'],
    queryFn: fetchSiteData,
    staleTime: 60_000,
    retry: 1,
  });
}
