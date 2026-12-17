import { useMemo, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { useSiteData } from '@/hooks/useSiteData';
import type { GalleryItem } from '@/lib/types';
import { cn } from '@/lib/utils';

export function GalleryPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const [category, setCategory] = useState<string>('All');
  const [active, setActive] = useState<GalleryItem | null>(null);

  const items = data?.gallery ?? [];
  const categories = useMemo(() => {
    const unique = Array.from(new Set(items.map((item) => item.category).filter(Boolean)));
    return ['All', ...unique];
  }, [items]);
  const filtered = category === 'All' ? items : items.filter((item) => item.category === category);

  return (
    <>
      <PageHero
        eyebrow="Gallery"
        title="Inside the hub"
        subtitle="A look at the zones, setups and sessions at Node Gaming Hub."
      />

      <section className="section">
        <div className="container">
          {isLoading && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="aspect-[4/3]" />
              ))}
            </div>
          )}
          {isError && <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />}
          {!isLoading && !isError && items.length === 0 && (
            <EmptyState
              icon={<ImageIcon className="h-6 w-6" />}
              title="Photos are on the way"
              description="We are updating our gallery with fresh photos of the zones and setups. Check back soon!"
            />
          )}
          {items.length > 0 && (
            <>
              {categories.length > 2 && (
                <div className="mb-6 flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={cn(
                        'rounded-full border px-3.5 py-1.5 text-sm transition-colors',
                        category === cat
                          ? 'border-primary/50 bg-primary/15 text-violet-200'
                          : 'border-white/10 text-muted-foreground hover:border-white/20 hover:text-foreground',
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActive(item)}
                    className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/[0.07] bg-card text-left focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img
                      src={item.image_url}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-4">
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      {item.caption && <p className="mt-0.5 line-clamp-1 text-xs text-white/70">{item.caption}</p>}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <Dialog open={Boolean(active)} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent className="max-w-3xl p-2 sm:p-3">
          {active && (
            <>
              <DialogTitle className="sr-only">{active.title}</DialogTitle>
              <DialogDescription className="sr-only">{active.caption ?? active.title}</DialogDescription>
              <img src={active.image_url} alt={active.title} className="max-h-[75dvh] w-full rounded-xl object-contain" />
              <div className="px-3 pb-2 pt-1">
                <p className="font-semibold">{active.title}</p>
                {active.caption && <p className="mt-1 text-sm text-muted-foreground">{active.caption}</p>}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
