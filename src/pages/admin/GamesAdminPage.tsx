import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import { friendlyError } from '@/lib/admin';
import { gameDurations, useGames, type CoverAttribution, type Game, type GameArtwork, type GameSuggestion } from '@/lib/games';
import { supabase } from '@/lib/supabase';
import type { Zone } from '@/lib/types';
import { formatDuration, formatPaise } from '@/lib/utils';

const covers = supabase.storage.from('game-covers');
const allowedCoverTypes: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const statusLabels = { draft: 'Draft', coming_soon: 'Coming soon', available: 'Bookable' };
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

function GameEditor({ game, zones, onDone }: { game: Game | null; zones: Zone[]; onDone: () => void }) {
  const [zoneId, setZoneId] = useState(game?.zone_id ?? zones[0]?.id ?? '');
  const [title, setTitle] = useState(game?.title ?? '');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [description, setDescription] = useState(game?.description ?? '');
  const [descriptionEdited, setDescriptionEdited] = useState(Boolean(game?.description));
  const [coverUrl, setCoverUrl] = useState(game?.cover_url ?? '');
  const [coverFile, setCoverFile] = useState<File>();
  const [wikidataId, setWikidataId] = useState(game?.wikidata_id ?? null);
  const [attribution, setAttribution] = useState<CoverAttribution | null>(game?.cover_attribution ?? null);
  const [status, setStatus] = useState<Game['status']>(game?.status ?? 'draft');
  const [customRates, setCustomRates] = useState(Boolean(game?.rates_paise));
  const [rates, setRates] = useState<Record<number, string>>(() => Object.fromEntries(
    Object.entries(game?.rates_paise ?? {}).map(([minutes, paise]) => [minutes, String(paise / 100)]),
  ));
  const zone = zones.find((item) => item.id === zoneId);
  const durations = zone?.durations ?? [];
  const client = useQueryClient();

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const suggestions = useQuery({
    queryKey: ['game-search', term],
    enabled: term.length >= 2 && search.trim() === term,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await apiPost<{ games: GameSuggestion[] }>('/api/admin/game-search',
        { query: term }, { token: session?.access_token, signal });
      return response.games;
    },
  });
  const artLookup = useMutation({
    mutationFn: async (entityId: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      const { artwork } = await apiPost<{ artwork: GameArtwork | null }>('/api/admin/game-search',
        { entity_id: entityId }, { token: session?.access_token });
      return artwork;
    },
    onSuccess: (artwork) => {
      if (artwork) {
        setCoverUrl(artwork.url);
        setAttribution(artwork.attribution);
      }
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!zone || !title.trim()) throw new Error('Choose a setup and enter a title.');
      const prices: Record<string, number> = {};
      if (customRates) {
        for (const duration of durations) {
          const value = rates[duration.minutes]?.trim();
          if (!value) continue;
          if (!/^\d{1,5}(\.\d{1,2})?$/.test(value) || Number(value) > 99999.99) {
            throw new Error(`Enter a valid price for ${formatDuration(duration.minutes)}.`);
          }
          prices[duration.minutes] = Math.round(Number(value) * 100);
        }
        if (!Object.keys(prices).length) throw new Error('Enter at least one session price, or select the standard setup rates.');
      }
      if (status === 'available' && !customRates && !gameDurations(zone).length) {
        throw new Error('Add a standard session price before making this game bookable.');
      }

      let path: string | undefined;
      let image = coverUrl.trim() || null;
      if (image && !/^https?:\/\/[^/\s]+/i.test(image)) throw new Error('Enter a valid cover URL.');
      if (coverFile) {
        const extension = allowedCoverTypes[coverFile.type];
        if (!extension || coverFile.size > 3 * 1024 * 1024) {
          throw new Error('Choose a JPEG, PNG, or WebP image under 3 MB.');
        }
        path = `${crypto.randomUUID()}.${extension}`;
        const { error } = await covers.upload(path, coverFile);
        if (error) throw error;
        image = covers.getPublicUrl(path).data.publicUrl;
      }
      const payload = {
        zone_id: zoneId, title: title.trim(), description: description.trim(), cover_url: image,
        cover_attribution: coverFile ? null : attribution, wikidata_id: wikidataId,
        igdb_id: game?.cover_url === image ? game?.igdb_id ?? null : null,
        status, rates_paise: customRates ? prices : null,
      };
      const { error } = game
        ? await supabase.from('games').update(payload).eq('id', game.id).select('id').single()
        : await supabase.from('games').insert(payload);
      if (error) {
        if (path) await covers.remove([path]);
        if (error.code === '23505') throw new Error('That title is already in the catalogue for this setup.');
        throw error;
      }
      const coverRoot = covers.getPublicUrl('').data.publicUrl;
      if (game?.cover_url && game.cover_url !== image && game.cover_url.startsWith(coverRoot)) {
        const oldPath = game.cover_url.slice(coverRoot.length);
        if (/^[a-f0-9-]+\.(jpg|png|webp)$/.test(oldPath)) await covers.remove([oldPath]);
      }
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['games'] });
      toast.success('Game saved.');
      onDone();
    },
  });

  function selectSuggestion(match: GameSuggestion) {
    setTitle(match.name.slice(0, 120));
    if (!descriptionEdited) setDescription(match.description.slice(0, 1000));
    setWikidataId(match.id);
    setSearch('');
    if (!coverFile && (!coverUrl || attribution)) {
      setCoverUrl('');
      setAttribution(null);
      artLookup.mutate(match.id);
    } else {
      artLookup.reset();
    }
  }

  return (
    <form className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (!artLookup.isPending && !save.isPending) save.mutate();
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="game-zone">Setup</Label>
          <select id="game-zone" className={selectClass} value={zoneId} onChange={(event) => {
            setZoneId(event.target.value);
            setRates({});
          }}>
            {zones.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="game-status">Visibility</Label>
          <select id="game-status" className={selectClass} value={status}
            onChange={(event) => setStatus(event.target.value as Game['status'])}>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="game-search">Find a game</Label>
        <Input id="game-search" autoComplete="off" value={search} maxLength={100} disabled={artLookup.isPending}
          placeholder="Start typing a game title" onChange={(event) => setSearch(event.target.value)} />
        {search.trim().length >= 2 && search.trim() === term && (
          <div className="text-sm" aria-live="polite">
            {suggestions.isFetching && <p>Searching Wikidata…</p>}
            {suggestions.isError && <p>{friendlyError(suggestions.error)}</p>}
            {suggestions.isSuccess && suggestions.data.length === 0 && <p>No matches. You can enter the details below.</p>}
            {Boolean(suggestions.data?.length) && <ul className="max-h-48 overflow-auto rounded-md border">
              {suggestions.data?.map((match) => <li key={match.id}>
                <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted"
                  onClick={() => selectSuggestion(match)}>
                  <span>
                    <span className="block font-medium">{match.name}</span>
                    <span className="block text-xs text-muted-foreground">{match.description}</span>
                  </span>
                </button>
              </li>)}
            </ul>}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="game-title">Game title</Label>
        <Input id="game-title" value={title} required maxLength={120} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="game-description">Description (optional)</Label>
        <Textarea id="game-description" value={description} maxLength={1000} rows={2}
          onChange={(event) => {
            setDescription(event.target.value);
            setDescriptionEdited(Boolean(event.target.value.trim()));
          }} />
      </div>
      <div className="flex items-start gap-3">
        {coverUrl && <img key={coverUrl} src={coverUrl} alt="Cover preview" className="h-20 w-16 rounded object-cover"
          onError={(event) => { event.currentTarget.hidden = true; }} />}
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="game-cover-url">Cover URL (optional)</Label>
          <Input id="game-cover-url" type="url" value={coverUrl} maxLength={2048} disabled={artLookup.isPending}
            onChange={(event) => { setCoverUrl(event.target.value); setAttribution(null); }} />
          <Label htmlFor="game-cover-upload">Or upload a cover (max 3 MB)</Label>
          <Input id="game-cover-upload" type="file" accept="image/jpeg,image/png,image/webp" disabled={artLookup.isPending}
            onChange={(event) => setCoverFile(event.target.files?.[0])} />
          <div className="text-xs text-muted-foreground" aria-live="polite">
            {artLookup.isPending && <p>Checking Wikimedia Commons for reusable artwork…</p>}
            {artLookup.isError && <p>Artwork lookup is unavailable. You can still upload a cover.</p>}
            {artLookup.isSuccess && !artLookup.data && <p>No reusable artwork found. Upload a cover or use the placeholder.</p>}
            {attribution && !coverFile && <a href={attribution.source_url} className="underline">
              Wikimedia Commons · {attribution.license}
            </a>}
          </div>
        </div>
      </div>
      <div className="space-y-2 border-t pt-3">
        <Label htmlFor="game-rate-type">Pricing</Label>
        <select id="game-rate-type" className={selectClass} value={customRates ? 'custom' : 'standard'}
          onChange={(event) => setCustomRates(event.target.value === 'custom')}>
          <option value="standard">Use standard setup rates</option>
          <option value="custom">Set custom prices for this game</option>
        </select>
        {customRates && <>
          <p className="text-xs text-muted-foreground">Price per person. Leave a length blank to disable it for this title.
            {' '}Manage session lengths under <Link to="/admin/pricing" className="underline">Rates &amp; offers</Link>.</p>
          <div className="grid grid-cols-2 gap-3">
            {durations.map((duration) => <div className="space-y-1" key={duration.id}>
              <Label htmlFor={`game-rate-${duration.id}`}>{formatDuration(duration.minutes)} (₹)</Label>
              <Input id={`game-rate-${duration.id}`} inputMode="decimal" value={rates[duration.minutes] ?? ''}
                onChange={(event) => setRates({ ...rates, [duration.minutes]: event.target.value })} />
            </div>)}
          </div>
        </>}
      </div>
      {save.isError && <p role="alert" className="text-sm text-destructive">{friendlyError(save.error)}</p>}
      <div className="flex justify-end"><Button disabled={save.isPending || artLookup.isPending}>{save.isPending ? 'Saving…' : 'Save game'}</Button></div>
    </form>
  );
}

function ControllerRates({ zone }: { zone: Zone }) {
  const client = useQueryClient();
  const [price, setPrice] = useState(String((zone.extra_controller_paise ?? 0) / 100));
  const save = useMutation({
    mutationFn: async () => {
      if (!/^\d{1,4}(\.\d{1,2})?$/.test(price)) {
        throw new Error('Enter a valid rental price.');
      }
      const { error } = await supabase.from('zones').update({
        extra_controller_paise: Math.round(Number(price) * 100),
      }).eq('id', zone.id).select('id').single();
      if (error) throw error;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['site-data'] });
      toast.success('Controller pricing saved.');
    },
  });
  return (
    <Card className="p-5">
      <h2 className="text-2xl font-semibold">Extra PS5 controllers</h2>
      <p className="mb-4 text-sm text-muted-foreground">A two-player booking automatically adds one extra controller, charged once for the whole session.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <div className="space-y-2">
          <Label htmlFor="controller-rate">Price per controller (₹)</Label>
          <Input id="controller-rate" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
        </div>
        <Button disabled={save.isPending} variant="outline">Save controller rates</Button>
      </form>
      {save.isError && <p role="alert" className="mt-2 text-sm text-destructive">{friendlyError(save.error)}</p>}
    </Card>
  );
}

export function GamesAdminPage() {
  const site = useSiteData();
  const games = useGames(true);
  const client = useQueryClient();
  const [editing, setEditing] = useState<Game | null | undefined>(undefined);
  const zones = site.data?.zones ?? [];
  const playstation = zones.find((zone) => zone.slug === 'console-lounge');
  const deletion = useMutation({
    mutationFn: async (game: Game) => {
      const { error } = await supabase.from('games').delete().eq('id', game.id).select('id').single();
      if (error) throw error;
    },
    onSuccess: (_, game) => {
      client.setQueriesData<Game[]>({ queryKey: ['games'] }, (current) => current?.filter((item) => item.id !== game.id));
      void client.invalidateQueries({ queryKey: ['games'] });
      void client.invalidateQueries({ queryKey: ['admin-bookings'] });
      void client.invalidateQueries({ queryKey: ['admin-booking-detail'] });
      toast.success('Game permanently deleted.');
    },
    onError: (error) => toast.error(friendlyError(error, 'Could not delete the game.')),
  });

  function confirmDelete(game: Game) {
    if (window.confirm(`Permanently delete “${game.title}” from the catalogue? This cannot be undone. Existing bookings keep their title and price.`)) {
      deletion.mutate(game);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Games" description="Manage the public catalogue, game-specific rates, and PS5 controller rentals." />
      <div className="flex flex-wrap gap-2">
        <Button disabled={!zones.length} onClick={() => setEditing(null)}><Plus className="h-4 w-4" /> Add game</Button>
        <Button asChild variant="outline"><Link to="/games">View catalogue</Link></Button>
      </div>
      {(games.isPending || site.isPending) && <LoadingBlock />}
      {(games.isError || site.isError) && <ErrorBlock message={friendlyError(games.error ?? site.error)} />}
      {games.isSuccess && !games.data.length && <EmptyBlock title="No games yet" description="Add a title to start building your catalogue." />}
      <div className="grid gap-3">
        {games.data?.map((game) => <Card key={game.id} className="flex flex-wrap items-center gap-4 p-4">
          {game.cover_url && <img src={game.cover_url} alt="" className="h-16 w-12 rounded object-cover" />}
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{game.title}</h2>
            <p className="text-sm text-muted-foreground">{zones.find((zone) => zone.id === game.zone_id)?.name ?? 'Inactive setup'}
              {' · '}{game.rates_paise ? Object.entries(game.rates_paise).map(([minutes, paise]) =>
                `${formatDuration(Number(minutes))} ${formatPaise(paise)}`).join(' · ') : 'Standard rates'}</p>
          </div>
          <Badge variant="secondary">{statusLabels[game.status]}</Badge>
          <Button variant="outline" size="sm" onClick={() => setEditing(game)}>Edit</Button>
          <Button variant="outline" size="sm" className="text-destructive"
            disabled={deletion.isPending} aria-label={`Delete ${game.title}`} onClick={() => confirmDelete(game)}>
            {deletion.isPending && deletion.variables.id === game.id ? 'Deleting…' : 'Delete'}
          </Button>
        </Card>)}
      </div>
      {playstation && <ControllerRates key={playstation.id} zone={playstation} />}
      <Dialog open={editing !== undefined} onOpenChange={(open) => { if (!open) setEditing(undefined); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit game' : 'Add game'}</DialogTitle>
            <DialogDescription>Look up a title and reusable artwork, or enter your own details.</DialogDescription>
          </DialogHeader>
          {editing !== undefined && <GameEditor game={editing} zones={zones} onDone={() => setEditing(undefined)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
