import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { GalleryItem } from '@/lib/types';

export const showcaseBucket = supabase.storage.from('gallery');
export const showcaseFileTypes: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm',
};

export function useShowcase(owner = false) {
  return useQuery({
    queryKey: ['showcase', owner],
    queryFn: async () => {
      const query = supabase.from('gallery_items').select('*')
        .order('sort_order').order('created_at', { ascending: false }).order('id');
      const { data, error } = await (owner ? query : query.eq('is_published', true));
      if (error) throw error;
      return data as GalleryItem[];
    },
  });
}
