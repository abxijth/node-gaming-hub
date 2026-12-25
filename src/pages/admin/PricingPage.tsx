import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, paiseToRupees, rupeesToPaise } from '@/components/admin/ui';
import { friendlyError } from '@/lib/admin';
import { supabase } from '@/lib/supabase';
import type { Promotion, Zone, ZoneDuration } from '@/lib/types';
import { formatDuration, formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function minutesToTimeInput(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function timeInputToMinutes(value: string): number | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 24 || m < 0 || m > 59) return null;
  if (h === 24 && m !== 0) return null;
  return h * 60 + m;
}

function DurationEditorDialog({
  open,
  zoneId,
  duration,
  onOpenChange,
}: {
  open: boolean;
  zoneId: string;
  duration: ZoneDuration | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [minutes, setMinutes] = useState('');
  const [price, setPrice] = useState('');
  const [label, setLabel] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [standard, setStandard] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMinutes(duration ? String(duration.minutes) : '');
    setPrice(duration ? paiseToRupees(duration.price_paise) : '');
    setLabel(duration?.label ?? '');
    setSortOrder(String(duration?.sort_order ?? 0));
    setActive(duration?.is_active ?? true);
    setStandard(duration?.is_standard ?? true);
    setError(null);
  }, [open, duration]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const mins = Number(minutes);
      if (!Number.isInteger(mins) || mins < 10 || mins > 720) throw new Error('Minutes must be a whole number between 10 and 720.');
      if (!Number.isFinite(Number(price)) || Number(price) < 0) throw new Error('Enter a valid price (₹).');
      const payload = {
        zone_id: zoneId,
        minutes: mins,
        price_paise: rupeesToPaise(price),
        label: label.trim() || null,
        sort_order: Number(sortOrder) || 0,
          is_active: active,
          is_standard: standard,
      };
      const { error: err } = duration
        ? await supabase.from('zone_durations').update(payload).eq('id', duration.id)
        : await supabase.from('zone_durations').insert(payload);
      if (err) throw err;
      toast.success(duration ? 'Session pricing updated.' : 'Session length added.');
      void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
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
          <DialogTitle>{duration ? 'Edit session pricing' : 'Add session length'}</DialogTitle>
          <DialogDescription>
            Enter the price per person for the full session.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="dur-minutes">Session length (minutes)</Label>
            <Input id="dur-minutes" type="number" min={10} max={720} step={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dur-price">Price per person (₹)</Label>
            <Input id="dur-price" inputMode="decimal" value={price} disabled={!standard} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dur-label">Display label (optional)</Label>
            <Input id="dur-label" placeholder="e.g. 1 hour" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dur-sort">Sort order</Label>
            <Input id="dur-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5 sm:col-span-2">
            <Label htmlFor="dur-active">Bookable on website</Label>
            <Switch id="dur-active" checked={active} onCheckedChange={setActive} />
          </div>
          <div className="flex items-center justify-between rounded-xl border px-3 py-2.5 sm:col-span-2">
            <Label htmlFor="dur-standard">Include in standard setup rates</Label>
            <Switch id="dur-standard" checked={standard} onCheckedChange={setStandard} />
          </div>
          {!standard && <p className="text-xs text-muted-foreground sm:col-span-2">This length can only be booked for a game with an explicit price.</p>}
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save pricing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PromotionEditorDialog({
  open,
  promotion,
  onOpenChange,
}: {
  open: boolean;
  promotion: Promotion | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [minPlayers, setMinPlayers] = useState('1');
  const [minSubtotal, setMinSubtotal] = useState('');
  const [useDays, setUseDays] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [useTime, setUseTime] = useState(false);
  const [startTime, setStartTime] = useState('17:00');
  const [endTime, setEndTime] = useState('19:00');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(promotion?.name ?? '');
    setDescription(promotion?.description ?? '');
    setDiscountType(promotion?.discount_type ?? 'percent');
    setDiscountValue(
      promotion
        ? promotion.discount_type === 'percent'
          ? String(promotion.discount_value)
          : paiseToRupees(promotion.discount_value)
        : '',
    );
    setMinPlayers(String(promotion?.min_players ?? 1));
    setMinSubtotal(promotion ? paiseToRupees(promotion.min_subtotal_paise) || '0' : '');
    setUseDays(Boolean(promotion?.days_of_week?.length));
    setDays(promotion?.days_of_week ?? []);
    setUseTime(promotion?.start_minute !== null && promotion?.start_minute !== undefined);
    setStartTime(minutesToTimeInput(promotion?.start_minute ?? 1020) || '17:00');
    setEndTime(minutesToTimeInput(promotion?.end_minute ?? 1140) || '19:00');
    setMaxDiscount(promotion?.max_discount_paise !== null && promotion?.max_discount_paise !== undefined ? paiseToRupees(promotion.max_discount_paise) : '');
    setStartsOn(promotion?.starts_on ?? '');
    setEndsOn(promotion?.ends_on ?? '');
    setSortOrder(String(promotion?.sort_order ?? 0));
    setActive(promotion?.is_active ?? true);
    setError(null);
  }, [open, promotion]);

  const toggleDay = (day: number, checked: boolean) => {
    setDays((current) => (checked ? [...new Set([...current, day])].sort((a, b) => a - b) : current.filter((d) => d !== day)));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!name.trim()) throw new Error('Enter an offer name.');
      const valueNumber = Number(discountValue);
      if (!Number.isFinite(valueNumber) || valueNumber <= 0) throw new Error('Enter a valid discount.');
      if (discountType === 'percent' && (valueNumber > 100 || !Number.isInteger(valueNumber))) {
        throw new Error('Percentage discount must be a whole number between 1 and 100.');
      }
      const startMinute = useTime ? timeInputToMinutes(startTime) : null;
      const endMinute = useTime ? timeInputToMinutes(endTime) : null;
      if (useTime && (startMinute === null || endMinute === null || endMinute <= startMinute)) {
        throw new Error('Enter a valid start and end time (e.g. 17:00 to 19:00).');
      }
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        discount_type: discountType,
        discount_value: discountType === 'percent' ? Math.round(valueNumber) : rupeesToPaise(valueNumber),
        min_players: Math.max(1, Math.round(Number(minPlayers) || 1)),
        min_subtotal_paise: rupeesToPaise(minSubtotal || '0'),
        days_of_week: useDays && days.length ? days : null,
        start_minute: startMinute,
        end_minute: endMinute,
        max_discount_paise: maxDiscount.trim() ? rupeesToPaise(maxDiscount) : null,
        starts_on: startsOn || null,
        ends_on: endsOn || null,
        sort_order: Number(sortOrder) || 0,
        is_active: active,
      };
      const { error: err } = promotion
        ? await supabase.from('promotions').update(payload).eq('id', promotion.id)
        : await supabase.from('promotions').insert(payload);
      if (err) throw err;
      toast.success(promotion ? 'Offer updated.' : 'Offer created.');
      void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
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
          <DialogTitle>{promotion ? 'Edit offer' : 'New offer'}</DialogTitle>
          <DialogDescription>
            Offers are applied automatically at checkout. If several offers qualify, only the single best one is applied — offers never stack.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="promo-name">Name</Label>
            <Input id="promo-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="promo-desc">Description (shown on website)</Label>
            <Input id="promo-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Discount type</Label>
            <Select
              value={discountType}
              onValueChange={(value) => {
                setDiscountType(value as 'percent' | 'fixed');
                setDiscountValue('');
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percent">Percentage off</SelectItem>
                <SelectItem value="fixed">Fixed amount off</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-value">{discountType === 'percent' ? 'Discount (%)' : 'Discount (₹)'}</Label>
            <Input
              id="promo-value"
              inputMode="decimal"
              placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 100'}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-min-players">Minimum players</Label>
            <Input id="promo-min-players" type="number" min={1} value={minPlayers} onChange={(e) => setMinPlayers(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-min-subtotal">Minimum subtotal (₹, 0 = none)</Label>
            <Input id="promo-min-subtotal" inputMode="decimal" value={minSubtotal} onChange={(e) => setMinSubtotal(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-max">Maximum discount (₹, optional)</Label>
            <Input id="promo-max" inputMode="decimal" placeholder="No cap" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-sort">Sort order</Label>
            <Input id="promo-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="space-y-3 rounded-xl border border-white/[0.08] p-3 sm:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="promo-use-days">Only on selected days</Label>
              <Switch id="promo-use-days" checked={useDays} onCheckedChange={(checked) => { setUseDays(checked); if (!checked) setDays([]); }} />
            </div>
            {useDays && (
              <div className="flex flex-wrap gap-3">
                {DAY_LABELS.map((label, day) => (
                  <label key={label} className="inline-flex items-center gap-2 text-sm">
                    <Checkbox checked={days.includes(day)} onCheckedChange={(checked) => toggleDay(day, checked === true)} />
                    {label}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-3 rounded-xl border border-white/[0.08] p-3 sm:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="promo-use-time">Only for start times in a window (IST)</Label>
              <Switch id="promo-use-time" checked={useTime} onCheckedChange={setUseTime} />
            </div>
            {useTime && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="promo-start">From</Label>
                  <Input id="promo-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="promo-end">Until</Label>
                  <Input id="promo-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </div>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-starts">Valid from (optional)</Label>
            <Input id="promo-starts" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-ends">Valid until (optional)</Label>
            <Input id="promo-ends" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5 sm:col-span-2">
            <Label htmlFor="promo-active">Active</Label>
            <Switch id="promo-active" checked={active} onCheckedChange={setActive} />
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PricingPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('sessions');
  const [zoneId, setZoneId] = useState('');
  const [durationEditorOpen, setDurationEditorOpen] = useState(false);
  const [editingDuration, setEditingDuration] = useState<ZoneDuration | null>(null);
  const [promotionEditorOpen, setPromotionEditorOpen] = useState(false);
  const [editingPromotion, setEditingPromotion] = useState<Promotion | null>(null);

  const pricingQuery = useQuery({
    queryKey: ['admin-pricing'],
    queryFn: async () => {
      const [zonesRes, durationsRes, promosRes] = await Promise.all([
        supabase.from('zones').select('*').order('sort_order'),
        supabase.from('zone_durations').select('*').order('sort_order'),
        supabase.from('promotions').select('*').order('sort_order'),
      ]);
      if (zonesRes.error) throw zonesRes.error;
      if (durationsRes.error) throw durationsRes.error;
      if (promosRes.error) throw promosRes.error;
      return {
        zones: (zonesRes.data ?? []) as Zone[],
        durations: (durationsRes.data ?? []) as ZoneDuration[],
        promotions: (promosRes.data ?? []) as Promotion[],
      };
    },
  });

  const zones = pricingQuery.data?.zones ?? [];
  const durations = pricingQuery.data?.durations ?? [];
  const promotions = pricingQuery.data?.promotions ?? [];

  useEffect(() => {
    if (!zoneId && zones.length) setZoneId(zones[0].id);
  }, [zones, zoneId]);

  const selectedZone = zones.find((z) => z.id === zoneId) ?? null;
  const zoneDurations = durations.filter((d) => d.zone_id === zoneId);

  const deleteDuration = async (duration: ZoneDuration) => {
    if (!window.confirm(`Delete the ${formatDuration(duration.minutes)} session price? Existing bookings keep their record.`)) return;
    const { error } = await supabase.from('zone_durations').delete().eq('id', duration.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Session price deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const toggleDurationActive = async (duration: ZoneDuration) => {
    const { error } = await supabase.from('zone_durations').update({ is_active: !duration.is_active }).eq('id', duration.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const deletePromotion = async (promotion: Promotion) => {
    if (!window.confirm(`Delete the “${promotion.name}” offer?`)) return;
    const { error } = await supabase.from('promotions').delete().eq('id', promotion.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Offer deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const togglePromotionActive = async (promotion: Promotion) => {
    const { error } = await supabase.from('promotions').update({ is_active: !promotion.is_active }).eq('id', promotion.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['admin-pricing'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Rates & offers"
        description="Set session prices per zone and configure automatic discounts. Prices entered here are the single source of truth used by the booking engine."
        actions={
          <Button variant="outline" size="sm" onClick={() => void pricingQuery.refetch()} disabled={pricingQuery.isFetching}>
            <RefreshCw className={`h-4 w-4 ${pricingQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      {pricingQuery.isLoading && <LoadingBlock label="Loading pricing…" />}
      {pricingQuery.isError && <ErrorBlock message={friendlyError(pricingQuery.error)} onRetry={() => void pricingQuery.refetch()} />}

      {pricingQuery.data && (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="sessions">Session pricing</TabsTrigger>
            <TabsTrigger value="promotions">Offers & discounts</TabsTrigger>
          </TabsList>

          <TabsContent value="sessions" className="space-y-4">
            <div className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2 sm:w-64">
                <Label>Zone</Label>
                <Select value={zoneId} onValueChange={setZoneId}>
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
              <Button
                size="sm"
                disabled={!selectedZone}
                onClick={() => {
                  setEditingDuration(null);
                  setDurationEditorOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add session length
              </Button>
            </div>

            {!selectedZone ? (
              <EmptyBlock title="No experiences yet" description="Create an experience under Settings → Equipment." />
            ) : zoneDurations.length === 0 ? (
              <EmptyBlock title="No session pricing yet" description={`Add at least one session length for ${selectedZone.name} so it can be booked.`} />
            ) : (
              <div className="surface overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Session</TableHead>
                      <TableHead>Label</TableHead>
                      <TableHead>Price / station</TableHead>
                      <TableHead>Order</TableHead>
                      <TableHead>Website</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zoneDurations.map((duration) => (
                      <TableRow key={duration.id}>
                        <TableCell className="font-medium">{formatDuration(duration.minutes)}</TableCell>
                        <TableCell className="text-muted-foreground">{duration.label || '—'}</TableCell>
                         <TableCell className="font-medium">{duration.is_standard === false ? 'Game-specific' : formatPaise(duration.price_paise)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{duration.sort_order}</TableCell>
                        <TableCell>
                          <Switch
                            checked={duration.is_active}
                            onCheckedChange={() => void toggleDurationActive(duration)}
                            aria-label={`Toggle ${formatDuration(duration.minutes)}`}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingDuration(duration);
                              setDurationEditorOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void deleteDuration(duration)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {selectedZone
                ? `${selectedZone.name}: 1 station holds ${selectedZone.players_per_resource} player${selectedZone.players_per_resource > 1 ? 's' : ''}. Stations required = ceil(players ÷ ${selectedZone.players_per_resource}).`
                : ''}
            </p>
          </TabsContent>

          <TabsContent value="promotions" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-2xl text-sm text-muted-foreground">
                Active offers are applied automatically to the best qualifying discount at checkout. Fixed offers are in rupees; percentage offers are whole numbers.
              </p>
              <Button
                size="sm"
                onClick={() => {
                  setEditingPromotion(null);
                  setPromotionEditorOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> New offer
              </Button>
            </div>
            {promotions.length === 0 ? (
              <EmptyBlock title="No offers yet" description="Create happy hours, squad discounts or seasonal offers." />
            ) : (
              <div className="surface overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Offer</TableHead>
                      <TableHead>Discount</TableHead>
                      <TableHead>Conditions</TableHead>
                      <TableHead>Active</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {promotions.map((promo) => (
                      <TableRow key={promo.id}>
                        <TableCell>
                          <p className="flex items-center gap-1.5 font-medium">
                            <Tag className="h-3.5 w-3.5 text-secondary" /> {promo.name}
                          </p>
                          {promo.description && <p className="mt-0.5 max-w-md text-xs text-muted-foreground">{promo.description}</p>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-medium">
                          {promo.discount_type === 'percent' ? `${promo.discount_value}% off` : `${formatPaise(promo.discount_value)} off`}
                          {promo.max_discount_paise !== null && (
                            <p className="text-[11px] font-normal text-muted-foreground">Cap {formatPaise(promo.max_discount_paise)}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <p>Min players: {promo.min_players}</p>
                          {promo.min_subtotal_paise > 0 && <p>Min subtotal: {formatPaise(promo.min_subtotal_paise)}</p>}
                          {promo.days_of_week?.length ? (
                            <p>Days: {promo.days_of_week.map((d) => DAY_LABELS[d] ?? d).join(', ')}</p>
                          ) : null}
                          {promo.start_minute !== null && promo.end_minute !== null && (
                            <p>Starts {minutesToTimeInput(promo.start_minute)}–{minutesToTimeInput(promo.end_minute)} IST</p>
                          )}
                          {(promo.starts_on || promo.ends_on) && (
                            <p>
                              {promo.starts_on || 'Any'} → {promo.ends_on || 'Any'}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={promo.is_active}
                            onCheckedChange={() => void togglePromotionActive(promo)}
                            aria-label={`Toggle ${promo.name}`}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingPromotion(promo);
                              setPromotionEditorOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void deletePromotion(promo)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {selectedZone && (
        <DurationEditorDialog
          open={durationEditorOpen}
          zoneId={selectedZone.id}
          duration={editingDuration}
          onOpenChange={setDurationEditorOpen}
        />
      )}
      <PromotionEditorDialog open={promotionEditorOpen} promotion={editingPromotion} onOpenChange={setPromotionEditorOpen} />
    </div>
  );
}
