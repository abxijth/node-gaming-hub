import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, splitList } from '@/components/admin/ui';
import { friendlyError } from '@/lib/admin';
import { supabase } from '@/lib/supabase';
import { cn, slugify } from '@/lib/utils';
import { toast } from 'sonner';

interface ZoneRow {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  equipment: string | null;
  features: string[];
  image_url: string | null;
  accent: 'violet' | 'cyan' | 'magenta' | 'lime';
  min_players: number;
  max_players: number;
  players_per_resource: number;
  sort_order: number;
  is_active: boolean;
}

interface ResourceRow {
  id: string;
  zone_id: string;
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

function ZoneEditorDialog({
  open,
  zone,
  onOpenChange,
}: {
  open: boolean;
  zone: ZoneRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [equipment, setEquipment] = useState('');
  const [features, setFeatures] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [accent, setAccent] = useState('violet');
  const [minPlayers, setMinPlayers] = useState('1');
  const [maxPlayers, setMaxPlayers] = useState('1');
  const [playersPerResource, setPlayersPerResource] = useState('1');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(zone?.name ?? '');
    setSlug(zone?.slug ?? '');
    setTagline(zone?.tagline ?? '');
    setDescription(zone?.description ?? '');
    setEquipment(zone?.equipment ?? '');
    setFeatures((zone?.features ?? []).join('\n'));
    setImageUrl(zone?.image_url ?? '');
    setAccent(zone?.accent ?? 'violet');
    setMinPlayers(String(zone?.min_players ?? 1));
    setMaxPlayers(String(zone?.max_players ?? 1));
    setPlayersPerResource(String(zone?.players_per_resource ?? 1));
    setSortOrder(String(zone?.sort_order ?? 0));
    setActive(zone?.is_active ?? true);
    setError(null);
  }, [open, zone]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        slug: (slug.trim() || slugify(name)).toLowerCase(),
        tagline: tagline.trim() || null,
        description: description.trim() || null,
        equipment: equipment.trim() || null,
        features: splitList(features.replace(/\n/g, ',')),
        image_url: imageUrl.trim() || null,
        accent,
        min_players: Number(minPlayers),
        max_players: Number(maxPlayers),
        players_per_resource: Number(playersPerResource),
        sort_order: Number(sortOrder) || 0,
        is_active: active,
      };
      if (!payload.name) throw new Error('Enter a zone name.');
      if (!/^[a-z0-9-]+$/.test(payload.slug)) throw new Error('Slug can contain lowercase letters, numbers and dashes only.');
      if (!(payload.min_players >= 1) || !(payload.max_players >= payload.min_players)) throw new Error('Max players must be at least min players.');
      if (!(payload.players_per_resource >= 1)) throw new Error('Players per station must be at least 1.');
      const { error: err } = zone
        ? await supabase.from('zones').update(payload).eq('id', zone.id)
        : await supabase.from('zones').insert(payload);
      if (err) throw err;
      toast.success(zone ? 'Zone updated.' : 'Zone created.');
      void queryClient.invalidateQueries({ queryKey: ['admin-zones'] });
      void queryClient.invalidateQueries({ queryKey: ['site-data'] });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{zone ? 'Edit zone' : 'New zone'}</DialogTitle>
          <DialogDescription>Zones group equipment and define session length pricing and player limits.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="z-name">Name</Label>
            <Input id="z-name" value={name} onChange={(e) => { setName(e.target.value); if (!zone) setSlug(slugify(e.target.value)); }} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-slug">Slug</Label>
            <Input id="z-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="z-tagline">Tagline</Label>
            <Input id="z-tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="z-desc">Description</Label>
            <Textarea id="z-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="z-equip">Equipment summary</Label>
            <Textarea id="z-equip" rows={2} value={equipment} onChange={(e) => setEquipment(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="z-features">Features (comma or line separated)</Label>
            <Textarea id="z-features" rows={2} value={features} onChange={(e) => setFeatures(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-image">Image URL (optional)</Label>
            <Input id="z-image" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-2">
            <Label>Accent colour</Label>
            <Select value={accent} onValueChange={setAccent}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="violet">Violet</SelectItem>
                <SelectItem value="cyan">Cyan</SelectItem>
                <SelectItem value="magenta">Magenta</SelectItem>
                <SelectItem value="lime">Lime</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-min">Min players</Label>
            <Input id="z-min" type="number" min={1} value={minPlayers} onChange={(e) => setMinPlayers(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-max">Max players</Label>
            <Input id="z-max" type="number" min={1} value={maxPlayers} onChange={(e) => setMaxPlayers(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-ppr">Players per station</Label>
            <Input id="z-ppr" type="number" min={1} value={playersPerResource} onChange={(e) => setPlayersPerResource(e.target.value)} />
            <p className="text-xs text-muted-foreground">PC = 1, Console = 4, VR = 1. Units are calculated automatically.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="z-sort">Sort order</Label>
            <Input id="z-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="z-active">Active on website</Label>
            <Switch id="z-active" checked={active} onCheckedChange={setActive} />
          </div>
        </div>
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save zone
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResourceEditorDialog({
  open,
  zoneId,
  resource,
  onOpenChange,
}: {
  open: boolean;
  zoneId: string;
  resource: ResourceRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCode(resource?.code ?? '');
    setName(resource?.name ?? '');
    setDescription(resource?.description ?? '');
    setSortOrder(String(resource?.sort_order ?? 0));
    setActive(resource?.is_active ?? true);
    setError(null);
  }, [open, resource]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        zone_id: zoneId,
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || null,
        sort_order: Number(sortOrder) || 0,
        is_active: active,
      };
      if (!payload.code || !payload.name) throw new Error('Enter a code and name.');
      const { error: err } = resource
        ? await supabase.from('resources').update(payload).eq('id', resource.id)
        : await supabase.from('resources').insert(payload);
      if (err) throw err;
      toast.success(resource ? 'Station updated.' : 'Station added.');
      void queryClient.invalidateQueries({ queryKey: ['admin-zones'] });
      void queryClient.invalidateQueries({ queryKey: ['site-data'] });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{resource ? 'Edit station' : 'Add station'}</DialogTitle>
          <DialogDescription>Each station is an individually bookable piece of equipment. Existing bookings reference stations by ID.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="r-code">Code</Label>
            <Input id="r-code" placeholder="PC-06" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="r-name">Display name</Label>
            <Input id="r-name" placeholder="PC Rig 06" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="r-desc">Description (optional)</Label>
            <Input id="r-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="r-sort">Sort order</Label>
            <Input id="r-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="r-active">Active / bookable</Label>
            <Switch id="r-active" checked={active} onCheckedChange={setActive} />
          </div>
        </div>
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save station
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ZonesResourcesPage() {
  const queryClient = useQueryClient();
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [zoneEditorOpen, setZoneEditorOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<ZoneRow | null>(null);
  const [resourceEditorOpen, setResourceEditorOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<ResourceRow | null>(null);

  const zonesQuery = useQuery({
    queryKey: ['admin-zones'],
    queryFn: async () => {
      const [zonesRes, resourcesRes] = await Promise.all([
        supabase.from('zones').select('*').order('sort_order'),
        supabase.from('resources').select('*').order('sort_order'),
      ]);
      if (zonesRes.error) throw zonesRes.error;
      if (resourcesRes.error) throw resourcesRes.error;
      const zones = (zonesRes.data ?? []) as ZoneRow[];
      const resources = (resourcesRes.data ?? []) as ResourceRow[];
      return { zones, resources };
    },
  });

  const zones = zonesQuery.data?.zones ?? [];
  const resources = zonesQuery.data?.resources ?? [];
  useEffect(() => {
    if (!selectedZoneId && zones.length) setSelectedZoneId(zones[0].id);
  }, [zones, selectedZoneId]);

  const selectedZone = zones.find((z) => z.id === selectedZoneId) ?? null;
  const zoneResources = resources.filter((r) => r.zone_id === selectedZoneId);

  const toggleZoneActive = async (zone: ZoneRow) => {
    const { error } = await supabase.from('zones').update({ is_active: !zone.is_active }).eq('id', zone.id);
    if (error) return toast.error(friendlyError(error));
    void queryClient.invalidateQueries({ queryKey: ['admin-zones'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const deleteResource = async (resource: ResourceRow) => {
    if (!window.confirm(`Delete station ${resource.code}? Stations with booking history cannot be deleted — deactivate them instead.`)) return;
    const { error } = await supabase.from('resources').delete().eq('id', resource.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Station deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-zones'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Zones & resources"
        description="Manage gaming zones, player limits and the individual stations that get reserved per booking."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void zonesQuery.refetch()} disabled={zonesQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${zonesQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button size="sm" onClick={() => { setEditingZone(null); setZoneEditorOpen(true); }}>
              <Plus className="h-4 w-4" /> New zone
            </Button>
          </>
        }
      />

      {zonesQuery.isLoading && <LoadingBlock label="Loading zones…" />}
      {zonesQuery.isError && <ErrorBlock message={friendlyError(zonesQuery.error)} onRetry={() => void zonesQuery.refetch()} />}

      {zonesQuery.data && (
        <>
          {zones.length === 0 ? (
            <EmptyBlock title="No zones yet" description="Create a zone, add session pricing, then add its stations." action={<Button size="sm" onClick={() => setZoneEditorOpen(true)}><Plus className="h-4 w-4" /> New zone</Button>} />
          ) : (
            <>
              <div className="surface overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Zone</TableHead>
                      <TableHead>Players</TableHead>
                      <TableHead>Per station</TableHead>
                      <TableHead>Stations</TableHead>
                      <TableHead>Website</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zones.map((zone) => (
                      <TableRow
                        key={zone.id}
                        className={cn(zone.id === selectedZoneId && 'bg-primary/[0.06]')}
                      >
                        <TableCell>
                          <p className="font-medium">{zone.name}</p>
                          <p className="text-xs text-muted-foreground">/{zone.slug} · {zone.accent}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{zone.min_players}–{zone.max_players}</TableCell>
                        <TableCell className="text-sm">{zone.players_per_resource} player{zone.players_per_resource > 1 ? 's' : ''}</TableCell>
                        <TableCell className="text-sm">{resources.filter((r) => r.zone_id === zone.id && r.is_active).length} active</TableCell>
                        <TableCell>
                          <Switch checked={zone.is_active} onCheckedChange={() => void toggleZoneActive(zone)} aria-label={`Toggle ${zone.name}`} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" onClick={() => setSelectedZoneId(zone.id)}>
                            Manage stations
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setEditingZone(zone); setZoneEditorOpen(true); }}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {selectedZone && (
                <div className="surface overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] p-4">
                    <div>
                      <h2 className="font-semibold">{selectedZone.name} stations</h2>
                      <p className="text-xs text-muted-foreground">
                        Bookings reserve units by station code. Deactivate a station to stop new bookings without deleting history.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select value={selectedZoneId} onValueChange={setSelectedZoneId}>
                        <SelectTrigger className="h-9 w-44 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {zones.map((zone) => (
                            <SelectItem key={zone.id} value={zone.id}>
                              {zone.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button size="sm" onClick={() => { setEditingResource(null); setResourceEditorOpen(true); }}>
                        <Plus className="h-4 w-4" /> Add station
                      </Button>
                    </div>
                  </div>
                  {zoneResources.length === 0 ? (
                    <p className="p-5 text-sm text-muted-foreground">No stations in this zone yet. Add stations so customers can book it.</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Code</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead>Order</TableHead>
                          <TableHead>Active</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {zoneResources.map((resource) => (
                          <TableRow key={resource.id}>
                            <TableCell className="font-mono text-xs font-semibold">{resource.code}</TableCell>
                            <TableCell>{resource.name}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{resource.description ?? '—'}</TableCell>
                            <TableCell className="text-xs">{resource.sort_order}</TableCell>
                            <TableCell>
                              <span className={cn('text-xs font-medium', resource.is_active ? 'text-emerald-300' : 'text-muted-foreground')}>
                                {resource.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button size="sm" variant="ghost" onClick={() => { setEditingResource(resource); setResourceEditorOpen(true); }}>
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void deleteResource(resource)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      <ZoneEditorDialog open={zoneEditorOpen} zone={editingZone} onOpenChange={setZoneEditorOpen} />
      {selectedZone && (
        <ResourceEditorDialog
          open={resourceEditorOpen}
          zoneId={selectedZone.id}
          resource={editingResource}
          onOpenChange={setResourceEditorOpen}
        />
      )}
    </div>
  );
}
