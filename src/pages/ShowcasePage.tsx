import { Images, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { useShowcase } from '@/lib/showcase';
import type { GalleryItem } from '@/lib/types';

function ShowcaseTile({ item }: { item: GalleryItem }) {
  const label = item.title ?? (item.video_url ? 'Showcase video' : 'Showcase photo');

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={`Open ${label}`}
          className="group block w-full overflow-hidden rounded-lg border bg-card text-left transition-colors hover:border-primary/60">
          <span className="relative grid aspect-video place-items-center overflow-hidden bg-gradient-to-br from-accent to-background">
            {item.image_url ? (
              <img src={item.image_url} alt="" loading="lazy" decoding="async"
                className="absolute inset-0 size-full object-cover transition-transform group-hover:scale-105" />
            ) : (
              <video src={`${item.video_url}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full object-cover" />
            )}
            {item.video_url && <span className="relative grid size-11 place-items-center rounded-full border border-white/25 bg-black/70 text-white">
              <Play aria-hidden="true" className="ml-0.5 size-4 fill-current" />
            </span>}
          </span>
          {item.title && <span className="block px-4 py-3 text-sm font-semibold">{item.title}</span>}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">{label}</DialogTitle>
          <DialogDescription className={item.caption ? undefined : 'sr-only'}>
            {item.caption || (item.video_url ? 'Video from Node Gaming Hub' : 'Photo from Node Gaming Hub')}
          </DialogDescription>
        </DialogHeader>
        {item.video_url ? <video src={item.video_url} poster={item.image_url ?? undefined} controls autoPlay playsInline
          aria-label={label} className="max-h-[65dvh] w-full rounded-md bg-black object-contain" />
          : <img src={item.image_url ?? undefined} alt={label} className="max-h-[65dvh] w-full rounded-md bg-black object-contain" />}
      </DialogContent>
    </Dialog>
  );
}

export function ShowcasePage() {
  const showcase = useShowcase();

  return <>
    <PageHero title="Showcase" subtitle="Photos and videos from inside Node Gaming Hub." />
    <section className="container py-8 sm:py-12" aria-label="Showcase media">
      {showcase.isPending ? <Skeleton className="h-44" aria-label="Loading showcase" />
        : showcase.isError ? <DataErrorState message={showcase.error.message} onRetry={() => void showcase.refetch()} />
        : !showcase.data.length ? <EmptyState icon={<Images aria-hidden="true" />} title="Photos and videos coming soon"
          description="Take a look at our setups while we get the showcase ready."
          action={<Button asChild variant="outline"><Link to="/zones">View setups</Link></Button>} />
        : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {showcase.data.map((item) => <ShowcaseTile key={item.id} item={item} />)}
        </div>}
    </section>
  </>;
}
