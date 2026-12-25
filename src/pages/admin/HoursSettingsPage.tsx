import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Clock, Loader2, Pencil, Plus, RefreshCw, Save, Settings2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { useAuth } from '@/hooks/useAuth';
import { friendlyError, isoToIstInput, istInputToIso } from '@/lib/admin';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import type { Closure, OpeningHourRow } from '@/lib/types';
import { toast } from 'sonner';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function minutesToHHMM(minutes: number): string {
  if (minutes >= 1440) return '24:00';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseHHMM(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (m < 0 || m > 59) return null;
  if (h === 24 && m === 0) return 1440;
  if (h < 0 || h > 23) return null;
  return h * 60 + m;
}

function parseTstzrange(range: string): [number, number] {
  const trimmed = range.trim();
  const body = trimmed.slice(1, -1);
  const parts = body.split(',');
  const parse = (raw: string | undefined): number => {
    if (!raw) return NaN;
    const cleaned = raw.trim().replace(/^"|"$/g, '');
    if (!cleaned || cleaned.toLowerCase() === 'infinity') return Infinity;
    if (cleaned.toLowerCase() === '-infinity') return -Infinity;
    const iso = cleaned.includes(' ') ? cleaned.replace(' ', 'T') : cleaned;
    return new Date(iso).getTime();
  };
  return [parse(parts[0]), parse(parts[1])];
}

function rangeLiteral(startIso: string, endIso: string): string {
  return `["${new Date(startIso).toISOString()}","${new Date(endIso).toISOString()}")`;
}

interface SettingField {
  key: string;
  label: string;
  hint?: string;
  type: 'text' | 'number' | 'url' | 'email' | 'tel' | 'textarea';
  placeholder?: string;
  min?: number;
  max?: number;
}

const SETTING_GROUPS: { title: string; description: string; fields: SettingField[] }[] = [
  {
    title: 'Venue contact details',
    description: 'Shown on the website, footer, contact page and WhatsApp links. Left blank until you fill them in.',
    fields: [
      { key: 'business_name', label: 'Business name', type: 'text' },
      { key: 'phone', label: 'Phone number', type: 'tel', placeholder: '+91 …' },
      { key: 'whatsapp_number', label: 'WhatsApp number', type: 'tel', placeholder: '10-digit mobile or +91…' },
      { key: 'email', label: 'Email address', type: 'email' },
      { key: 'address', label: 'Full address', type: 'textarea' },
      { key: 'map_url', label: 'Google Maps embed URL', type: 'url', hint: 'Used to embed the map on the Contact page. Paste a Google Maps embed URL.' },
      { key: 'instagram_url', label: 'Instagram profile URL', type: 'url' },
    ],
  },
  {
    title: 'UPI payment details',
    description: 'Customers paying by UPI are shown this UPI ID and name. Payments are never auto-verified — staff verify each reference manually.',
    fields: [
      { key: 'upi_id', label: 'UPI ID', type: 'text', placeholder: 'yourname@bank' },
      { key: 'upi_name', label: 'UPI account name', type: 'text' },
      { key: 'upi_verify_hold_minutes', label: 'UPI verification hold (minutes)', type: 'number', min: 30, max: 1440, hint: 'After a customer submits a UTR, hold the station for up to this long, but no later than the session start. Staff must check the credit in the UPI/bank app; submitting a UTR does not confirm payment.' },
    ],
  },
  {
    title: 'Booking rules',
    description: 'These control how online booking behaves. Changing them affects new bookings immediately.',
    fields: [
      { key: 'hold_minutes', label: 'Pending hold (minutes)', type: 'number', min: 5, max: 1440, hint: 'How long an unconfirmed online booking holds equipment before expiring.' },
      { key: 'slot_interval_minutes', label: 'Slot interval (minutes)', type: 'number', min: 10, max: 60, hint: 'Start times are offered at this interval, e.g. 30 = 5:00, 5:30, 6:00.' },
      { key: 'max_advance_days', label: 'Booking window (days ahead)', type: 'number', min: 1, max: 365 },
      { key: 'min_notice_minutes', label: 'Minimum notice (minutes)', type: 'number', min: 0, max: 1440, hint: 'How soon before a session customers can still book.' },
      { key: 'cancellation_notice_hours', label: 'Cancellation notice (hours)', type: 'number', min: 0, max: 168, hint: 'Shown in booking terms / used for guidance.' },
    ],
  },
];

function OpeningHoursTab({ hours }: { hours: OpeningHourRow[] }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Record<number, { is_closed: boolean; open: string; close: string }>>(() => {
    const init: Record<number, { is_closed: boolean; open: string; close: string }> = {};
    for (let day = 0; day < 7; day += 1) {
      const existing = hours.find((row) => row.day_of_week === day);
      init[day] = {
        is_closed: existing?.is_closed ?? false,
        open: minutesToHHMM(existing?.open_minute ?? 1020),
        close: minutesToHHMM(existing?.close_minute ?? 1440),
      };
    }
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (day: number, patch: Partial<{ is_closed: boolean; open: string; close: string }>) => {
    setRows((current) => ({ ...current, [day]: { ...current[day], ...patch } }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = [];
      for (let day = 0; day < 7; day += 1) {
        const row = rows[day];
        const open = parseHHMM(row.open);
        const close = parseHHMM(row.close);
        if (open === null || close === null) throw new Error(`${DAY_NAMES[day]}: enter times as HH:MM (e.g. 17:00 and 24:00).`);
        if (close <= open) throw new Error(`${DAY_NAMES[day]}: closing time must be after opening time.`);
        payload.push({
          day_of_week: day,
          is_closed: row.is_closed,
          open_minute: open,
          close_minute: close,
        });
      }
      const { error: err } = await supabase.from('opening_hours').upsert(payload, { onConflict: 'day_of_week' });
      if (err) throw err;
      toast.success('Opening hours saved.');
      void queryClient.invalidateQueries({ queryKey: ['admin-hours-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['site-data'] });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="surface space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Opening hours</h2>
          <p className="text-xs text-muted-foreground">
            Times are in IST (Asia/Kolkata). Use 24:00 for midnight. Sessions must fit inside opening hours.
          </p>
        </div>
        <Button size="sm" onClick={() => void save()} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save opening hours
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-white/[0.07]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Day</TableHead>
              <TableHead>Closed</TableHead>
              <TableHead>Opens (IST)</TableHead>
              <TableHead>Closes (IST)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {DAY_NAMES.map((name, day) => (
              <TableRow key={name}>
                <TableCell className="font-medium">
                  {name}
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">({day})</span>
                </TableCell>
                <TableCell>
                  <Switch
                    checked={rows[day].is_closed}
                    onCheckedChange={(checked) => update(day, { is_closed: checked })}
                    aria-label={`${name} closed`}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    className="h-9 w-28 text-sm"
                    placeholder="17:00"
                    value={rows[day].open}
                    disabled={rows[day].is_closed}
                    onChange={(e) => update(day, { open: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    className="h-9 w-28 text-sm"
                    placeholder="24:00"
                    value={rows[day].close}
                    disabled={rows[day].is_closed}
                    onChange={(e) => update(day, { close: e.target.value })}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}

function ClosureEditorDialog({
  open,
  closure,
  zones,
  resources,
  onOpenChange,
}: {
  open: boolean;
  closure: Closure | null;
  zones: { id: string; name: string }[];
  resources: { id: string; zone_id: string; code: string; name: string }[];
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [scope, setScope] = useState<'venue' | 'zone' | 'resource'>('venue');
  const [zoneId, setZoneId] = useState('');
  const [resourceId, setResourceId] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(closure?.title ?? '');
    setReason(closure?.reason ?? '');
    if (closure) {
      const [start, end] = parseTstzrange(closure.time_range);
      setStartInput(Number.isFinite(start) ? isoToIstInput(new Date(start).toISOString()) : '');
      setEndInput(Number.isFinite(end) ? isoToIstInput(new Date(end).toISOString()) : '');
      setScope(closure.resource_id ? 'resource' : closure.zone_id ? 'zone' : 'venue');
      setZoneId(closure.zone_id ?? '');
      setResourceId(closure.resource_id ?? '');
    } else {
      setStartInput('');
      setEndInput('');
      setScope('venue');
      setZoneId('');
      setResourceId('');
    }
    setActive(closure?.is_active ?? true);
    setError(null);
  }, [open, closure]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!title.trim()) throw new Error('Enter a title, e.g. “Private event” or “Holiday”.');
      if (!startInput || !endInput) throw new Error('Choose a start and end date & time (IST).');
      const startIso = istInputToIso(startInput);
      const endIso = istInputToIso(endInput);
      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) throw new Error('End time must be after start time.');
      if (scope === 'zone' && !zoneId) throw new Error('Choose a zone.');
      if (scope === 'resource' && !resourceId) throw new Error('Choose a station.');

      const payload = {
        title: title.trim(),
        reason: reason.trim() || null,
        time_range: rangeLiteral(startIso, endIso),
        resource_id: scope === 'resource' ? resourceId : null,
        zone_id: scope === 'zone' ? zoneId : null,
        is_active: active,
      };
      const { error: err } = closure
        ? await supabase.from('closures').update(payload).eq('id', closure.id)
        : await supabase.from('closures').insert(payload);
      if (err) throw err;
      toast.success(closure ? 'Closure updated.' : 'Closure added.');
      void queryClient.invalidateQueries({ queryKey: ['admin-hours-settings'] });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const availableResources = zoneId ? resources.filter((r) => r.zone_id === zoneId) : resources;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{closure ? 'Edit closure' : 'Add closure'}</DialogTitle>
          <DialogDescription>
            Closures block new online bookings and hide affected slots. Existing bookings are not cancelled automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="cl-title">Title</Label>
            <Input id="cl-title" placeholder="e.g. Diwali holiday, Private tournament" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="cl-reason">Internal note (optional)</Label>
            <Textarea id="cl-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cl-start">Starts (IST)</Label>
            <Input id="cl-start" type="datetime-local" value={startInput} onChange={(e) => setStartInput(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cl-end">Ends (IST)</Label>
            <Input id="cl-end" type="datetime-local" value={endInput} onChange={(e) => setEndInput(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Applies to</Label>
            <Select
              value={scope}
              onValueChange={(value) => {
                setScope(value as 'venue' | 'zone' | 'resource');
                if (value === 'venue') {
                  setZoneId('');
                  setResourceId('');
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="venue">Entire venue</SelectItem>
                <SelectItem value="zone">One zone</SelectItem>
                <SelectItem value="resource">One station</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {(scope === 'zone' || scope === 'resource') && (
            <div className="space-y-2">
              <Label>Zone</Label>
              <Select value={zoneId} onValueChange={(value) => { setZoneId(value); setResourceId(''); }}>
                <SelectTrigger>
                  <SelectValue placeholder="Select zone" />
                </SelectTrigger>
                <SelectContent>
                  {zones.map((zone) => (
                    <SelectItem key={zone.id} value={zone.id}>
                      {zone.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {scope === 'resource' && (
            <div className="space-y-2">
              <Label>Station</Label>
              <Select value={resourceId} onValueChange={setResourceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select station" />
                </SelectTrigger>
                <SelectContent>
                  {availableResources.map((resource) => (
                    <SelectItem key={resource.id} value={resource.id}>
                      {resource.code} — {resource.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5 sm:col-span-2">
            <Label htmlFor="cl-active">Closure active</Label>
            <Switch id="cl-active" checked={active} onCheckedChange={setActive} />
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save closure
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ClosuresTab({
  closures,
  zones,
  resources,
}: {
  closures: Closure[];
  zones: { id: string; name: string }[];
  resources: { id: string; zone_id: string; code: string; name: string }[];
}) {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Closure | null>(null);

  const sorted = useMemo(
    () => [...closures].sort((a, b) => parseTstzrange(b.time_range)[0] - parseTstzrange(a.time_range)[0]),
    [closures],
  );

  const scopeLabel = (closure: Closure): string => {
    if (closure.resource_id) {
      const resource = resources.find((r) => r.id === closure.resource_id);
      return resource ? `Station ${resource.code}` : 'Station';
    }
    if (closure.zone_id) return zones.find((z) => z.id === closure.zone_id)?.name ?? 'Zone';
    return 'Entire venue';
  };

  const toggleActive = async (closure: Closure) => {
    const { error } = await supabase.from('closures').update({ is_active: !closure.is_active }).eq('id', closure.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['admin-hours-settings'] });
  };

  const remove = async (closure: Closure) => {
    if (!window.confirm(`Delete closure “${closure.title}”?`)) return;
    const { error } = await supabase.from('closures').delete().eq('id', closure.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Closure deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-hours-settings'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Block time for holidays, maintenance or private events. Closures are applied immediately to availability and booking validation.
        </p>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setEditorOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Add closure
        </Button>
      </div>

      {sorted.length === 0 ? (
        <EmptyBlock
          title="No closures scheduled"
          description="Add a closure for holidays, maintenance or private events so customers cannot book over them."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add closure
            </Button>
          }
        />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Closure</TableHead>
                <TableHead>When (IST)</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((closure) => {
                const [start, end] = parseTstzrange(closure.time_range);
                return (
                  <TableRow key={closure.id}>
                    <TableCell>
                      <p className="font-medium">{closure.title}</p>
                      {closure.reason && <p className="text-xs text-muted-foreground">{closure.reason}</p>}
                    </TableCell>
                    <TableCell className="text-xs">
                      <p>{Number.isFinite(start) ? formatIstDateTime(new Date(start).toISOString()) : '—'}</p>
                      <p className="text-muted-foreground">
                        to {Number.isFinite(end) ? formatIstDateTime(new Date(end).toISOString()) : 'Ongoing'}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm">{scopeLabel(closure)}</TableCell>
                    <TableCell>
                      <Switch checked={closure.is_active} onCheckedChange={() => void toggleActive(closure)} aria-label={`Toggle ${closure.title}`} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(closure);
                          setEditorOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void remove(closure)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <ClosureEditorDialog
        open={editorOpen}
        closure={editing}
        zones={zones}
        resources={resources}
        onOpenChange={setEditorOpen}
      />
    </div>
  );
}

function SettingsTab({ settings }: { settings: Record<string, unknown> }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const group of SETTING_GROUPS) {
      for (const field of group.fields) {
        const raw = settings[field.key];
        init[field.key] = raw === null || raw === undefined
          ? field.key === 'upi_verify_hold_minutes' ? '1440' : ''
          : String(raw);
      }
    }
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setValue = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = [];
      for (const group of SETTING_GROUPS) {
        for (const field of group.fields) {
          const raw = values[field.key]?.trim() ?? '';
          let value: string | number = raw;
          if (field.type === 'number') {
            const num = Number(raw);
            if (!Number.isFinite(num) || !Number.isInteger(num)) throw new Error(`${field.label}: enter a whole number.`);
            if (field.min !== undefined && num < field.min) throw new Error(`${field.label}: must be at least ${field.min}.`);
            if (field.max !== undefined && num > field.max) throw new Error(`${field.label}: must be at most ${field.max}.`);
            value = num;
          }
          if (field.type === 'email' && raw && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) {
            throw new Error('Enter a valid email address.');
          }
          payload.push({ key: field.key, value, updated_at: new Date().toISOString(), updated_by: user?.id ?? null });
        }
      }
      const { error: err } = await supabase.from('settings').upsert(payload, { onConflict: 'key' });
      if (err) throw err;
      toast.success('Settings saved. Contact details update across the website immediately.');
      void queryClient.invalidateQueries({ queryKey: ['admin-hours-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['site-data'] });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {SETTING_GROUPS.map((group) => (
        <div key={group.title} className="surface space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{group.title}</h2>
              <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">{group.description}</p>
            </div>
            {group.title === 'Venue contact details' && (
              <Button size="sm" onClick={() => void save()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save settings
              </Button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields.map((field) => (
              <div key={field.key} className={`space-y-2 ${field.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
                <Label htmlFor={`setting-${field.key}`}>{field.label}</Label>
                {field.type === 'textarea' ? (
                  <Textarea
                    id={`setting-${field.key}`}
                    rows={2}
                    value={values[field.key] ?? ''}
                    onChange={(e) => setValue(field.key, e.target.value)}
                  />
                ) : (
                  <Input
                    id={`setting-${field.key}`}
                    type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : field.type === 'email' ? 'email' : 'text'}
                    inputMode={field.type === 'tel' ? 'tel' : undefined}
                    min={field.min}
                    max={field.max}
                    placeholder={field.placeholder}
                    value={values[field.key] ?? ''}
                    onChange={(e) => setValue(field.key, e.target.value)}
                  />
                )}
                {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      <div className="flex justify-end">
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save all settings
        </Button>
      </div>
    </div>
  );
}

export function HoursSettingsPage() {
  const [tab, setTab] = useState('hours');

  const dataQuery = useQuery({
    queryKey: ['admin-hours-settings'],
    queryFn: async () => {
      const [hoursRes, closuresRes, settingsRes, zonesRes, resourcesRes] = await Promise.all([
        supabase.from('opening_hours').select('*').order('day_of_week'),
        supabase.from('closures').select('*').order('created_at', { ascending: false }),
        supabase.from('settings').select('key, value'),
        supabase.from('zones').select('id, name').order('sort_order'),
        supabase.from('resources').select('id, zone_id, code, name').order('sort_order'),
      ]);
      const error = hoursRes.error ?? closuresRes.error ?? settingsRes.error ?? zonesRes.error ?? resourcesRes.error;
      if (error) throw error;
      const settingsMap: Record<string, unknown> = {};
      for (const row of (settingsRes.data ?? []) as { key: string; value: unknown }[]) settingsMap[row.key] = row.value;
      return {
        hours: (hoursRes.data ?? []) as OpeningHourRow[],
        closures: (closuresRes.data ?? []) as Closure[],
        settings: settingsMap,
        zones: (zonesRes.data ?? []) as { id: string; name: string }[],
        resources: (resourcesRes.data ?? []) as { id: string; zone_id: string; code: string; name: string }[],
      };
    },
  });

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Hours & rules"
        description="Configure opening hours, closures, venue contact details, UPI details and booking rules."
        actions={
          <Button variant="outline" size="sm" onClick={() => void dataQuery.refetch()} disabled={dataQuery.isFetching}>
            <RefreshCw className={`h-4 w-4 ${dataQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      {dataQuery.isLoading && <LoadingBlock label="Loading settings…" />}
      {dataQuery.isError && <ErrorBlock message={friendlyError(dataQuery.error)} onRetry={() => void dataQuery.refetch()} />}

      {dataQuery.data && (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="hours"><Clock className="h-3.5 w-3.5" /> Opening hours</TabsTrigger>
            <TabsTrigger value="closures"><CalendarOff className="h-3.5 w-3.5" /> Closures</TabsTrigger>
            <TabsTrigger value="settings"><Settings2 className="h-3.5 w-3.5" /> Contact & rules</TabsTrigger>
          </TabsList>
          <TabsContent value="hours">
            <OpeningHoursTab hours={dataQuery.data.hours} />
          </TabsContent>
          <TabsContent value="closures">
            <ClosuresTab
              closures={dataQuery.data.closures}
              zones={dataQuery.data.zones}
              resources={dataQuery.data.resources}
            />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsTab settings={dataQuery.data.settings} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
