import lounge from '@/assets/venue/lounge.webp';
import playstation from '@/assets/venue/playstation-area.webp';
import racing from '@/assets/venue/sim-racing-rig.webp';
import entrance from '@/assets/venue/entrance.webp';

export const venuePhotos = {
  lounge,
  playstation,
  racing,
  entrance,
} as const;

/** Use the configured zone photo when available, otherwise the matching venue photo. */
export function setupPhoto(slug: string, photoUrl?: string | null): string | null {
  if (photoUrl) return photoUrl;
  if (slug === 'console-lounge') return venuePhotos.playstation;
  if (slug === 'sim-racing') return venuePhotos.racing;
  return null;
}
