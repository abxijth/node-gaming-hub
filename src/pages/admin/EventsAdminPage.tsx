import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Pencil, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, paiseToRupees, rupeesToPaise } from '@/components/admin/ui';
import { friendlyError, isoToIstInput, istInputToIso, todayIst } from '@/lib/admin';
import { downloadCsv } from '@/lib/csv';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import type { EventRegistration, SiteEvent } from '@/lib/types';
import { formatPaise, slugify } from '@/lib/utils';
import { toast } from 'sonner';

const STATUS_TONE: Record<string, string> = {
  draft: 'border-zinc-500/30 bg-zinc-500/15 text-zinc-300',
  published: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  cancelled: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
};

const REG_TONE: Record<string, string> = {
  new: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  confirmed: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  waitlisted: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
  cancelled: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
};

function EventEditorDialog({
  open,
  event,
  onOpenChange,
}: {
  open: boolean;
  event: SiteEvent | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<'tournament' | 'event' | 'offer'>('tournament');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [venueInfo, setVenueInfo] = useState('');
  const [entryFee, setEntryFee] = useState('');
  const [capacity, setCapacity] = useState('');
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<'draft' | 'published' | 'cancelled'>('draft');
  const [featured, setFeatured] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(event?.title ?? '');
    setSlug(event?.slug ?? '');
    setSummary(event?.summary ?? '');
    setDescription(event?.description ?? '');
    setEventType(event?.event_type ?? 'tournament');
    setStartsAt(event ? isoToIstInput(event.starts_at) : '');
    setEndsAt(event?.ends_at ? isoToIstInput(event.ends_at) : '');
    setVenueInfo(event?.venue_info ?? '');
    setEntryFee(event ? paiseToRupees(event.entry_fee_paise) || '0' : '');
    setCapacity(event?.capacity ? String(event.capacity) : '');
    setRegistrationOpen(event?.registration_open ?? true);
    setImageUrl(event?.image_url ?? '');
    setStatus(event?.status ?? 'draft');
    setFeatured(event?.is_featured ?? false);
    setError(null);
  }, [open, event]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!title.trim()) throw new Error('Enter an event title.');
      if (!startsAt) throw new Error('Choose a start date and time (IST).');
      const finalSlug = (slug.trim() || slugify(title)).toLowerCase();
      if (!/^[a-z0-9-]+$/.test(finalSlug)) throw new Error('Slug can contain lowercase letters, numbers and dashes only.');
      const startsIso = istInputToIso(startsAt);
      const endsIso = endsAt ? istInputToIso(endsAt) : null;
      if (endsIso && new Date(endsIso).getTime() <= new Date(startsIso).getTime()) {
        throw new Error('End time must be after the start time.');
      }
      const capNumber = capacity.trim() ? Number(capacity) : null;
      if (capNumber !== null && (!Number.isInteger(capNumber) || capNumber <= 0)) {
        throw new Error('Capacity must be a whole number greater than zero, or left blank for unlimited.');
      }
      const payload = {
        title: title.trim(),
        slug: finalSlug,
        summary: summary.trim() || null,
        description: description.trim() || null,
        event_type: eventType,
        starts_at: startsIso,
        ends_at: endsIso,
        venue_info: venueInfo.trim() || null,
        entry_fee_paise: rupeesToPaise(entryFee || '0'),
        capacity: capNumber,
        registration_open: registrationOpen,
        image_url: imageUrl.trim() || null,
        status,
        is_featured: featured,
      };
      const { error: err } = event
        ? await supabase.from('events').update(payload).eq('id', event.id)
        : await supabase.from('events').insert(payload);
      if (err) throw err;
      toast.success(event ? 'Event updated.' : 'Event created.');
      void queryClient.invalidateQueries({ queryKey: ['admin-events'] });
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
          <DialogTitle>{event ? 'Edit event' : 'New event'}</DialogTitle>
          <DialogDescription>Published events appear on the website and can accept registrations while registration is open.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ev-title">Title</Label>
            <Input id="ev-title" value={title} onChange={(e) => { setTitle(e.target.value); if (!event) setSlug(slugify(e.target.value)); }} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-slug">Slug</Label>
            <Input id="ev-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="ev-summary">Short summary</Label>
            <Input id="ev-summary" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="ev-desc">Description</Label>
            <Textarea id="ev-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Type</Label>
            <Select value={eventType} onValueChange={(value) => setEventType(value as SiteEvent['event_type'])}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tournament">Tournament</SelectItem>
                <SelectItem value="event">Event</SelectItem>
                <SelectItem value="offer">Offer</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as SiteEvent['status'])}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft (hidden)</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-start">Starts (IST)</Label>
            <Input id="ev-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-end">Ends (optional, IST)</Label>
            <Input id="ev-end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-venue">Venue / location info</Label>
            <Input id="ev-venue" placeholder="Node Gaming Hub — PC Arena" value={venueInfo} onChange={(e) => setVenueInfo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-fee">Entry fee (₹, 0 = free)</Label>
            <Input id="ev-fee" inputMode="decimal" value={entryFee} onChange={(e) => setEntryFee(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-cap">Capacity (optional)</Label>
            <Input id="ev-cap" type="number" min={1} placeholder="Unlimited" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ev-image">Image URL (optional)</Label>
            <Input id="ev-image" placeholder="https://…" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="ev-reg-open">Registration open</Label>
            <Switch id="ev-reg-open" checked={registrationOpen} onCheckedChange={setRegistrationOpen} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="ev-featured">Featured</Label>
            <Switch id="ev-featured" checked={featured} onCheckedChange={setFeatured} />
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save event
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RegistrationsDialog({ event, onClose }: { event: SiteEvent | null; onClose: () => void }) {
  const queryClient = useQueryClient();

  const registrationsQuery = useQuery({
    queryKey: ['admin-event-registrations', event?.id],
    enabled: Boolean(event),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('event_registrations')
        .select('*')
        .eq('event_id', event!.id)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as EventRegistration[];
    },
  });

  const updateStatus = async (id: string, status: EventRegistration['status']) => {
    const { error } = await supabase.from('event_registrations').update({ status }).eq('id', id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Registration updated.');
    void queryClient.invalidateQueries({ queryKey: ['admin-event-registrations', event?.id] });
    void queryClient.invalidateQueries({ queryKey: ['admin-events'] });
  };

  const rows = registrationsQuery.data ?? [];

  const exportCsv = () => {
    if (!event) return;
    downloadCsv(
      `event-${event.slug}-registrations-${todayIst()}.csv`,
      ['Name', 'Phone', 'Email', 'Notes', 'Status', 'Registered at (IST)'],
      rows.map((row) => [row.name, row.phone, row.email ?? '', row.notes ?? '', row.status, formatIstDateTime(row.created_at)]),
    );
  };

  return (
    <Dialog open={Boolean(event)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrations — {event?.title}</DialogTitle>
          <DialogDescription>
            {rows.length} registration{rows.length === 1 ? '' : 's'}
            {event?.capacity ? ` · Capacity ${event.capacity}` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
        {registrationsQuery.isLoading && <LoadingBlock label="Loading registrations…" />}
        {registrationsQuery.isError && <ErrorBlock message={friendlyError(registrationsQuery.error)} onRetry={() => void registrationsQuery.refetch()} />}
        {registrationsQuery.data && (rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No registrations yet.</p>
        ) : (
          <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-white/[0.07]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <p className="font-medium">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.phone}{row.email ? ` · ${row.email}` : ''}</p>
                      <p className="text-[11px] text-muted-foreground">{formatIstDateTime(row.created_at)}</p>
                    </TableCell>
                    <TableCell className="max-w-[220px] text-xs text-muted-foreground">{row.notes || '—'}</TableCell>
                    <TableCell>
                      <Select value={row.status} onValueChange={(value) => void updateStatus(row.id, value as EventRegistration['status'])}>
                        <SelectTrigger className="h-8 w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">New</SelectItem>
                          <SelectItem value="confirmed">Confirmed</SelectItem>
                          <SelectItem value="waitlisted">Waitlisted</SelectItem>
                          <SelectItem value="cancelled">Cancelled</SelectItem>
                        </SelectContent>
                      </Select>
                      <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${REG_TONE[row.status]}`}>
                        {row.status}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EventsAdminPage() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SiteEvent | null>(null);
  const [viewingRegs, setViewingRegs] = useState<SiteEvent | null>(null);

  const eventsQuery = useQuery({
    queryKey: ['admin-events'],
    queryFn: async () => {
      const [eventsRes, regsRes] = await Promise.all([
        supabase.from('events').select('*').order('starts_at', { ascending: false }),
        supabase.from('event_registrations').select('event_id, status'),
      ]);
      if (eventsRes.error) throw eventsRes.error;
      if (regsRes.error) throw regsRes.error;
      return {
        events: (eventsRes.data ?? []) as SiteEvent[],
        registrations: (regsRes.data ?? []) as { event_id: string; status: EventRegistration['status'] }[],
      };
    },
  });

  const events = eventsQuery.data?.events ?? [];
  const regs = eventsQuery.data?.registrations ?? [];

  const countsByEvent = useMemo(() => {
    const map: Record<string, { total: number; active: number }> = {};
    for (const reg of regs) {
      if (!map[reg.event_id]) map[reg.event_id] = { total: 0, active: 0 };
      map[reg.event_id].total += 1;
      if (reg.status === 'new' || reg.status === 'confirmed') map[reg.event_id].active += 1;
    }
    return map;
  }, [regs]);

  const removeEvent = async (event: SiteEvent) => {
    if (!window.confirm(`Delete “${event.title}”? This also removes its registrations.`)) return;
    const { error } = await supabase.from('events').delete().eq('id', event.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Event deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-events'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Events & tournaments"
        description="Create tournaments, community nights and offers. Manage registrations and export attendee lists."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void eventsQuery.refetch()} disabled={eventsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${eventsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> New event
            </Button>
          </>
        }
      />

      {eventsQuery.isLoading && <LoadingBlock label="Loading events…" />}
      {eventsQuery.isError && <ErrorBlock message={friendlyError(eventsQuery.error)} onRetry={() => void eventsQuery.refetch()} />}

      {eventsQuery.data && (events.length === 0 ? (
        <EmptyBlock
          title="No events yet"
          description="Create your first tournament or community event."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> New event
            </Button>
          }
        />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Entry</TableHead>
                <TableHead>Registrations</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.map((event) => {
                const counts = countsByEvent[event.id] ?? { total: 0, active: 0 };
                return (
                  <TableRow key={event.id}>
                    <TableCell>
                      <p className="font-medium">{event.title}</p>
                      <p className="text-xs capitalize text-muted-foreground">{event.event_type}{event.is_featured ? ' · featured' : ''}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      <p>{formatIstDateTime(event.starts_at)}</p>
                      {event.ends_at && <p className="text-muted-foreground">to {formatIstDateTime(event.ends_at)}</p>}
                    </TableCell>
                    <TableCell className="text-sm">{event.entry_fee_paise > 0 ? formatPaise(event.entry_fee_paise) : 'Free'}</TableCell>
                    <TableCell className="text-sm">
                      {counts.active}
                      {event.capacity ? ` / ${event.capacity}` : ' registered'}
                      {counts.total !== counts.active && (
                        <p className="text-[11px] text-muted-foreground">{counts.total} total incl. cancelled</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_TONE[event.status]}`}>
                        {event.status}
                      </span>
                      {!event.registration_open && <p className="mt-1 text-[10px] text-muted-foreground">Registration closed</p>}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => setViewingRegs(event)}>
                        <Users className="h-3.5 w-3.5" /> Registrations
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(event);
                          setEditorOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void removeEvent(event)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ))}

      <EventEditorDialog open={editorOpen} event={editing} onOpenChange={setEditorOpen} />
      <RegistrationsDialog event={viewingRegs} onClose={() => setViewingRegs(null)} />
    </div>
  );
}
