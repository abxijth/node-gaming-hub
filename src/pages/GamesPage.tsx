import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Gamepad2, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DataErrorState, EmptyState } from '@/components/PublicLayout';
import { useSiteData } from '@/hooks/useSiteData';
import { gameDurations, useGames, type Game } from '@/lib/games';
import type { Zone } from '@/lib/types';
import { formatDuration, formatPaise, getErrorMessage } from '@/lib/utils';

function SetupIcon({ slug, className }: { slug: string; className?: string }) {
  if (slug !== 'sim-racing') return <Gamepad2 aria-hidden="true" className={className} />;
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="m3.6 9 6.5 2m10.3-2-6.5 2M12 14v7" />
    </svg>
  );
}

function gameBookingPath(game: Game, zone: Zone) {
  return `/booking?${new URLSearchParams({ zone: zone.slug, game: game.id })}`;
}

function searchText(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function GameSessionOptions({ game, zone }: { game: Game; zone: Zone }) {
  const rates = gameDurations(zone, game);
  const bookable = game.status === 'available' && Boolean(zone.resources?.length && rates.length);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Prices per person</p>
      {rates.length > 0 && <ul className="flex flex-wrap gap-1.5" aria-label="Session prices">
        {rates.map((rate) => <li key={rate.id} className="rounded border px-2 py-1 text-xs tabular-nums">
          {formatDuration(rate.minutes)} · <strong>{formatPaise(rate.price_paise)}</strong>
        </li>)}
      </ul>}
      {bookable ? (
        <Button asChild size="sm" className="w-full">
          <Link to={gameBookingPath(game, zone)}>Book this game</Link>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{game.status === 'coming_soon' ? 'Coming soon' : 'Not bookable right now'}</p>
      )}
    </div>
  );
}

function GameTile({ game, zone, onDetails }: { game: Game; zone: Zone; onDetails: (trigger: HTMLButtonElement) => void }) {
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const coverButton = useRef<HTMLButtonElement>(null);
  const cover = game.cover_url === failedCover ? null : game.cover_url;

  useEffect(() => {
    if (!previewOpen) return;
    const dismissPreview = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (preview.current?.contains(document.activeElement)) coverButton.current?.focus();
      setPreviewOpen(false);
    };
    window.addEventListener('keydown', dismissPreview);
    return () => window.removeEventListener('keydown', dismissPreview);
  }, [previewOpen]);

  function placePreview(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || !preview.current?.offsetHeight) return;
    const tile = event.currentTarget;
    const bounds = tile.getBoundingClientRect();
    const gap = 10;
    const inset = 14;
    const maxWidth = 288;
    const rightSpace = window.innerWidth - bounds.right - inset - gap;
    const leftSpace = bounds.left - inset - gap;
    const left = rightSpace < maxWidth && leftSpace > rightSpace;
    tile.dataset.previewSide = left ? 'left' : 'right';
    preview.current.style.width = `${Math.min(maxWidth, Math.max(0, left ? leftSpace : rightSpace))}px`;
    const remainingHeight = window.innerHeight - bounds.top - inset;
    preview.current.style.top = `${Math.min(0, remainingHeight - preview.current.offsetHeight)}px`;
    setPreviewOpen(true);
  }

  return (
    <article className="catalogue-tile min-w-0" aria-label={game.title} data-preview-open={previewOpen}
      onPointerEnter={placePreview}
      onPointerLeave={() => { if (!preview.current?.contains(document.activeElement)) setPreviewOpen(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPreviewOpen(false); }}>
      <div className="catalogue-tile-frame rounded-md border bg-card">
        <button ref={coverButton} type="button" onClick={(event) => {
          setPreviewOpen(false);
          onDetails(event.currentTarget);
        }} aria-haspopup="dialog" aria-label={`Details for ${game.title}`}
          className="relative grid w-full aspect-[616/353] place-items-center overflow-hidden rounded-[5px] bg-gradient-to-br from-primary/25 via-muted to-background text-center">
          <span className="grid max-w-[85%] justify-items-center gap-1 px-2 text-sm font-semibold sm:text-base">
            <SetupIcon slug={zone.slug} className="size-6 text-primary" />
            {game.title}
          </span>
          {cover && (
            <img key={cover} src={cover} alt="" loading="lazy" decoding="async"
              onError={() => setFailedCover(cover)} className="absolute inset-0 h-full w-full object-cover" />
          )}
          <span title={zone.name}
            className="absolute right-2 top-2 grid size-7 place-items-center rounded-md bg-black/75 text-white ring-1 ring-inset ring-white/20 sm:size-8">
            <SetupIcon slug={zone.slug} className="size-4 sm:size-[17px]" />
            <span className="sr-only">{zone.name}</span>
          </span>
        </button>
      </div>
      <div ref={preview} className="catalogue-tile-preview rounded-md border bg-popover p-4 shadow-2xl">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-primary">
          <SetupIcon slug={zone.slug} className="size-4" />{zone.name}
        </div>
        <p className="line-clamp-2 text-base font-semibold leading-snug">{game.title}</p>
        {game.description && <p className="mt-2 line-clamp-5 text-sm leading-relaxed text-muted-foreground">{game.description}</p>}
        <div className="mt-3 border-t pt-3"><GameSessionOptions game={game} zone={zone} /></div>
      </div>
    </article>
  );
}

export function GamesPage() {
  const site = useSiteData();
  const catalogue = useGames();
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [details, setDetails] = useState<{ game: Game; zone: Zone } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const detailsTrigger = useRef<HTMLButtonElement | null>(null);
  const zones = site.data?.zones ?? [];
  const terms = searchText(search).split(' ').filter(Boolean);
  const hasFilters = Boolean(terms.length || filter);
  const loaded = site.isSuccess && catalogue.isSuccess;
  const games = (catalogue.data ?? []).flatMap((game) => {
    const zone = zones.find((item) => item.id === game.zone_id);
    if (!zone || (filter && zone.id !== filter)) return [];
    const title = searchText(game.title);
    return terms.every((term) => title.includes(term)) ? [{ game, zone }] : [];
  });

  return (
    <>
      <header className="border-b bg-card/60">
        <div className="container py-6 sm:py-9">
          <h1 className="text-4xl font-bold uppercase sm:text-5xl">Games catalogue</h1>
          <p className="mt-2 text-sm text-muted-foreground">Browse the lineup and pick your next session.</p>
        </div>
      </header>
      <section className="overflow-x-clip">
        <div className="container space-y-5 py-6 sm:py-9">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div role="search" aria-label="Games catalogue" className="relative w-full md:max-w-sm">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input ref={searchInput} type="search" aria-label="Search games" placeholder="Search games…"
                autoComplete="off" spellCheck={false} value={search} onChange={(event) => setSearch(event.target.value)}
                className="h-11 bg-card pl-9 pr-11 [&::-webkit-search-cancel-button]:appearance-none" />
              {search && <Button type="button" variant="ghost" size="icon" aria-label="Clear search"
                className="absolute inset-y-1 right-1 size-9 text-muted-foreground" onClick={() => {
                  setSearch('');
                  searchInput.current?.focus();
                }}>
                <X aria-hidden="true" className="size-4" />
              </Button>}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by setup">
              <Button size="sm" variant={!filter ? 'default' : 'outline'} aria-pressed={!filter}
                onClick={() => setFilter('')}>All games</Button>
              {zones.map((zone) => (
                <Button key={zone.id} size="sm" variant={filter === zone.id ? 'default' : 'outline'}
                  aria-pressed={filter === zone.id} onClick={() => setFilter(zone.id)}>
                  <SetupIcon slug={zone.slug} className="size-4" />{zone.name}
                </Button>
              ))}
            </div>
          </div>
          {(site.isPending || catalogue.isPending) && <p role="status">Loading the catalogue…</p>}
          {(site.isError || catalogue.isError) && <DataErrorState
            message={getErrorMessage(site.error ?? catalogue.error)}
            onRetry={() => { void site.refetch(); void catalogue.refetch(); }} />}
          {loaded && <p role="status" className="sr-only">{games.length} {games.length === 1 ? 'game' : 'games'} found</p>}
          {loaded && !games.length && (hasFilters
            ? <EmptyState title="No matching games" description="Try another title or reset your filters."
              action={<Button variant="outline" onClick={() => {
                setSearch('');
                setFilter('');
                searchInput.current?.focus();
              }}>Reset filters</Button>} />
            : <EmptyState title="No games listed yet" description="You can still reserve a setup and choose what to play at the venue." />)}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {games.map(({ game, zone }) => <GameTile key={game.id} game={game} zone={zone}
              onDetails={(trigger) => {
                detailsTrigger.current = trigger;
                setDetails({ game, zone });
              }} />)}
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t pt-5 text-sm text-muted-foreground">
            <Link to="/booking" className="font-medium text-primary hover:underline">Book a setup and pick a game at the venue</Link>
            {catalogue.data?.some((game) => game.igdb_id) &&
              <a href="https://www.igdb.com/" className="hover:underline">Game data and cover art: IGDB</a>}
            {catalogue.data?.some((game) => game.wikidata_id) &&
              <a href="https://www.wikidata.org/" className="hover:underline">Game metadata: Wikidata</a>}
          </div>
        </div>
      </section>
      <Dialog open={Boolean(details)} onOpenChange={(open) => { if (!open) setDetails(null); }}>
        {details && <DialogContent className="max-h-[85dvh] overflow-y-auto" onCloseAutoFocus={(event) => {
          if (!detailsTrigger.current?.isConnected) return;
          event.preventDefault();
          detailsTrigger.current.focus();
        }}>
          <DialogHeader>
            <div className="flex items-center gap-2 text-sm font-medium text-primary">
              <SetupIcon slug={details.zone.slug} className="size-4" />{details.zone.name}
            </div>
            <DialogTitle className="text-3xl">{details.game.title}</DialogTitle>
            <DialogDescription>{details.game.description || 'See the available session prices below.'}</DialogDescription>
          </DialogHeader>
          <GameSessionOptions game={details.game} zone={details.zone} />
          {details.game.cover_attribution && <p className="text-xs text-muted-foreground">
            <a href={details.game.cover_attribution.source_url} className="underline">{details.game.cover_attribution.title}</a>
            {details.game.cover_attribution.creator && ` by ${details.game.cover_attribution.creator}`} ·{' '}
            {details.game.cover_attribution.license_url
              ? <a href={details.game.cover_attribution.license_url} className="underline">{details.game.cover_attribution.license}</a>
              : details.game.cover_attribution.license}
          </p>}
        </DialogContent>}
      </Dialog>
    </>
  );
}
