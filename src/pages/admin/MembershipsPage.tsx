import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock, paiseToRupees, rupeesToPaise, splitList } from '@/components/admin/ui';
import { useAuth } from '@/hooks/useAuth';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError, rpc, todayIst } from '@/lib/admin';
import { downloadCsv } from '@/lib/csv';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime, formatIstDateLong } from '@/lib/time';
import type { Membership, MembershipTransaction, Plan } from '@/lib/types';
import { formatDuration, formatHoursFromMinutes, formatPaise, slugify } from '@/lib/utils';
import {
  buildCustomerWhatsAppLink,
  membershipActivatedMessage,
  membershipExpiringMessage,
  membershipRenewedMessage,
} from '@/lib/whatsapp';
import { toast } from 'sonner';

interface MembershipRow extends Membership {
  created_at: string;
}

interface EnquiryRow {
  id: string;
  name: string;
  phone: string;
  message: string | null;
  status: 'new' | 'contacted' | 'converted' | 'closed';
  created_at: string;
  plan: { name: string } | null;
}

function statusTone(status: string): string {
  switch (status) {
    case 'active':
      return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300';
    case 'exhausted':
      return 'border-amber-500/30 bg-amber-500/15 text-amber-300';
    case 'expired':
      return 'border-zinc-500/30 bg-zinc-500/15 text-zinc-300';
    default:
      return 'border-rose-500/30 bg-rose-500/15 text-rose-300';
  }
}

function PlanEditorDialog({
  open,
  plan,
  onOpenChange,
}: {
  open: boolean;
  plan: Plan | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [hours, setHours] = useState('');
  const [validity, setValidity] = useState('30');
  const [features, setFeatures] = useState('');
  const [popular, setPopular] = useState(false);
  const [active, setActive] = useState(true);
  const [sortOrder, setSortOrder] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? '');
    setSlug(plan?.slug ?? '');
    setDescription(plan?.description ?? '');
    setPrice(plan ? paiseToRupees(plan.price_paise) : '');
    setHours(plan ? String(plan.minutes / 60) : '');
    setValidity(String(plan?.validity_days ?? 30));
    setFeatures((plan?.features ?? []).join('\n'));
    setPopular(plan?.is_popular ?? false);
    setActive(plan?.is_active ?? true);
    setSortOrder(String(plan?.sort_order ?? 0));
    setError(null);
  }, [open, plan]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const pricePaise = rupeesToPaise(price);
      const minutes = Math.round(Number(hours) * 60);
      if (!name.trim()) throw new Error('Enter a plan name.');
      if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Enter valid hours.');
      const payload = {
        name: name.trim(),
        slug: (slug.trim() || slugify(name)).toLowerCase(),
        description: description.trim() || null,
        price_paise: pricePaise,
        minutes,
        validity_days: Number(validity) || 30,
        features: splitList(features.replace(/\n/g, ',')),
        is_popular: popular,
        is_active: active,
        sort_order: Number(sortOrder) || 0,
      };
      if (!/^[a-z0-9-]+$/.test(payload.slug)) throw new Error('Slug can contain lowercase letters, numbers and dashes only.');
      if (popular) {
        let reset = supabase.from('plans').update({ is_popular: false }).eq('is_popular', true);
        if (plan) reset = reset.neq('id', plan.id);
        const { error: resetError } = await reset;
        if (resetError) throw resetError;
      }
      if (plan) {
        const { error: err } = await supabase.from('plans').update(payload).eq('id', plan.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('plans').insert(payload);
        if (err) throw err;
      }
      toast.success(plan ? 'Plan updated.' : 'Plan created.');
      void queryClient.invalidateQueries({ queryKey: ['admin-plans'] });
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{plan ? 'Edit membership plan' : 'New membership plan'}</DialogTitle>
          <DialogDescription>Plans are shown on the website and used when activating or renewing memberships.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="pl-name">Name</Label>
            <Input id="pl-name" value={name} onChange={(e) => { setName(e.target.value); if (!plan) setSlug(slugify(e.target.value)); }} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pl-slug">Slug</Label>
            <Input id="pl-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pl-price">Price (₹)</Label>
            <Input id="pl-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pl-hours">Gaming hours</Label>
            <Input id="pl-hours" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pl-validity">Validity (days)</Label>
            <Input id="pl-validity" type="number" value={validity} onChange={(e) => setValidity(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pl-sort">Sort order</Label>
            <Input id="pl-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="pl-desc">Description</Label>
            <Input id="pl-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="pl-features">Features (one per line or comma separated)</Label>
            <Textarea id="pl-features" rows={3} value={features} onChange={(e) => setFeatures(e.target.value)} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="pl-popular">Mark as most popular</Label>
            <Switch id="pl-popular" checked={popular} onCheckedChange={setPopular} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <Label htmlFor="pl-active">Visible on website</Label>
            <Switch id="pl-active" checked={active} onCheckedChange={setActive} />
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlansTab() {
  const { profile } = useAuth();
  const [editing, setEditing] = useState<Plan | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const queryClient = useQueryClient();
  const isOwner = profile?.role === 'owner';

  const plansQuery = useQuery({
    queryKey: ['admin-plans'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plans').select('*').order('sort_order');
      if (error) throw error;
      return (data ?? []) as Plan[];
    },
  });

  const removePlan = async (plan: Plan) => {
    if (!window.confirm(`Delete the “${plan.name}” plan? Existing memberships keep their record.`)) return;
    const { error } = await supabase.from('plans').delete().eq('id', plan.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Plan deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-plans'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const toggleActive = async (plan: Plan) => {
    const { error } = await supabase.from('plans').update({ is_active: !plan.is_active }).eq('id', plan.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['admin-plans'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  if (!isOwner) {
    return <EmptyBlock title="Owner access required" description="Only the hub owner can manage membership plans." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Changes to plans update pricing and plan cards on the public website.</p>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setEditorOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> New plan
        </Button>
      </div>
      {plansQuery.isLoading && <LoadingBlock />}
      {plansQuery.isError && <ErrorBlock message={friendlyError(plansQuery.error)} onRetry={() => void plansQuery.refetch()} />}
      {plansQuery.data && (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Hours</TableHead>
                <TableHead>Validity</TableHead>
                <TableHead>Website</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plansQuery.data.map((plan) => (
                <TableRow key={plan.id}>
                  <TableCell>
                    <p className="font-medium">
                      {plan.name} {plan.is_popular && <span className="ml-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-violet-200">Popular</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">/{plan.slug}</p>
                  </TableCell>
                  <TableCell>{formatPaise(plan.price_paise)}</TableCell>
                  <TableCell>{formatHoursFromMinutes(plan.minutes)}</TableCell>
                  <TableCell>{plan.validity_days} days</TableCell>
                  <TableCell>
                    <Switch checked={plan.is_active} onCheckedChange={() => void toggleActive(plan)} aria-label={`Toggle ${plan.name}`} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(plan); setEditorOpen(true); }}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => void removePlan(plan)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <PlanEditorDialog open={editorOpen} plan={editing} onOpenChange={setEditorOpen} />
    </div>
  );
}

function EnquiriesTab({ plans }: { plans: Plan[] }) {
  const queryClient = useQueryClient();

  const enquiriesQuery = useQuery({
    queryKey: ['admin-membership-enquiries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('membership_enquiries')
        .select('id, name, phone, message, status, created_at, plan:plans(name)')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as unknown as EnquiryRow[];
    },
  });

  const updateStatus = async (id: string, status: EnquiryRow['status']) => {
    const { error } = await supabase.from('membership_enquiries').update({ status }).eq('id', id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Enquiry updated.');
    void queryClient.invalidateQueries({ queryKey: ['admin-membership-enquiries'] });
  };

  const rows = enquiriesQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              `membership-enquiries-${todayIst()}.csv`,
              ['Name', 'Phone', 'Plan', 'Message', 'Status', 'Created at (IST)'],
              rows.map((row) => [row.name, row.phone, row.plan?.name ?? '', row.message ?? '', row.status, formatIstDateTime(row.created_at)]),
            )
          }
        >
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>
      {enquiriesQuery.isLoading && <LoadingBlock />}
      {enquiriesQuery.isError && <ErrorBlock message={friendlyError(enquiriesQuery.error)} onRetry={() => void enquiriesQuery.refetch()} />}
      {enquiriesQuery.data && (rows.length === 0 ? (
        <EmptyBlock title="No membership enquiries yet" description="Enquiries sent from the membership page appear here." />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Enquiry</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <p className="font-medium">{row.name} · {row.phone}</p>
                    {row.message && <p className="mt-0.5 max-w-md text-xs text-muted-foreground">{row.message}</p>}
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{formatIstDateTime(row.created_at)}</p>
                  </TableCell>
                  <TableCell>{row.plan?.name ?? '—'}</TableCell>
                  <TableCell>
                    <Select value={row.status} onValueChange={(value) => void updateStatus(row.id, value as EnquiryRow['status'])}>
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">New</SelectItem>
                        <SelectItem value="contacted">Contacted</SelectItem>
                        <SelectItem value="converted">Converted</SelectItem>
                        <SelectItem value="closed">Closed</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const msg = `Hi ${row.name}, thanks for your interest in ${row.plan?.name ?? 'a'} membership at Node Gaming Hub!`;
                        const url = buildCustomerWhatsAppLink(row.phone, msg);
                        if (url) window.open(url, '_blank');
                      }}
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">{plans.length} active plan{plans.length === 1 ? '' : 's'} available for enquiries.</p>
    </div>
  );
}

export function MembershipsPage() {
  const queryClient = useQueryClient();
  const { data: site } = useSiteData();
  const settings = site?.settings ?? {};
  const [tab, setTab] = useState('members');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activateOpen, setActivateOpen] = useState(false);
  const [renewing, setRenewing] = useState<MembershipRow | null>(null);
  const [adjusting, setAdjusting] = useState<MembershipRow | null>(null);
  const [viewingTx, setViewingTx] = useState<MembershipRow | null>(null);

  // Activate form state
  const [actName, setActName] = useState('');
  const [actPhone, setActPhone] = useState('');
  const [actEmail, setActEmail] = useState('');
  const [actPlan, setActPlan] = useState('');
  const [actMethod, setActMethod] = useState('cash');
  const [actReference, setActReference] = useState('');
  const [actNotes, setActNotes] = useState('');
  // Renew state
  const [renewMethod, setRenewMethod] = useState('cash');
  const [renewReference, setRenewReference] = useState('');
  const [renewNotes, setRenewNotes] = useState('');
  // Adjust state
  const [adjustMode, setAdjustMode] = useState<'add' | 'remove'>('add');
  const [adjustMinutes, setAdjustMinutes] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const membershipsQuery = useQuery({
    queryKey: ['admin-memberships'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memberships')
        .select(
          'id, member_code, status, balance_minutes, purchased_minutes, starts_at, expires_at, created_at, customer:customers(id, name, phone, email), plan:plans(id, name, price_paise, minutes, validity_days)',
        )
        .order('created_at', { ascending: false })
        .limit(400);
      if (error) throw error;
      return (data ?? []) as unknown as MembershipRow[];
    },
  });

  const transactionsQuery = useQuery({
    queryKey: ['admin-membership-tx', viewingTx?.id],
    enabled: Boolean(viewingTx),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('membership_transactions')
        .select('*')
        .eq('membership_id', viewingTx!.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as MembershipTransaction[];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = membershipsQuery.data ?? [];
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!term) return true;
      return [row.member_code, row.customer?.name ?? '', row.customer?.phone ?? '', row.customer?.email ?? '', row.plan?.name ?? ''].some((v) =>
        v.toLowerCase().includes(term),
      );
    });
  }, [membershipsQuery.data, search, statusFilter]);

  const plans = site?.plans ?? [];

  useEffect(() => {
    if (!activateOpen) return;
    setActPlan((current) => current || plans[0]?.id || '');
  }, [activateOpen, plans]);

  const activationMutation = async () => {
    setBusy(true);
    setDialogError(null);
    try {
      const membership = await rpc<Membership>('admin_activate_membership', {
        p_payload: {
          customer_name: actName.trim(),
          phone: actPhone.trim(),
          email: actEmail.trim(),
          plan_id: actPlan,
          payment_method: actMethod,
          payment_reference: actReference.trim(),
          notes: actNotes.trim(),
        },
      });
      toast.success(`Membership activated: ${membership.member_code}`);
      const wa = buildCustomerWhatsAppLink(membership.customer.phone, membershipActivatedMessage(membership, settings));
      if (wa) window.open(wa, '_blank');
      void queryClient.invalidateQueries({ queryKey: ['admin-memberships'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      setActivateOpen(false);
      setActName('');
      setActPhone('');
      setActEmail('');
      setActReference('');
      setActNotes('');
    } catch (err) {
      setDialogError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const renewMutation = async () => {
    if (!renewing) return;
    setBusy(true);
    setDialogError(null);
    try {
      const membership = await rpc<Membership>('admin_renew_membership', {
        p_membership_id: renewing.id,
        p_payment_method: renewMethod,
        p_payment_reference: renewReference.trim() || null,
        p_notes: renewNotes.trim() || null,
      });
      toast.success('Membership renewed.');
      const wa = buildCustomerWhatsAppLink(membership.customer.phone, membershipRenewedMessage(membership, settings));
      if (wa) window.open(wa, '_blank');
      void queryClient.invalidateQueries({ queryKey: ['admin-memberships'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      setRenewing(null);
    } catch (err) {
      setDialogError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const adjustMutation = async () => {
    if (!adjusting) return;
    setBusy(true);
    setDialogError(null);
    try {
      const minutes = Math.round(Number(adjustMinutes));
      if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Enter a positive number of minutes.');
      await rpc('admin_adjust_membership', {
        p_membership_id: adjusting.id,
        p_minutes_delta: adjustMode === 'add' ? minutes : -minutes,
        p_note: adjustNote.trim(),
      });
      toast.success('Membership balance adjusted.');
      void queryClient.invalidateQueries({ queryKey: ['admin-memberships'] });
      setAdjusting(null);
    } catch (err) {
      setDialogError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleMembershipStatus = async (row: MembershipRow) => {
    const next = row.status === 'cancelled' ? 'active' : 'cancelled';
    if (!window.confirm(next === 'cancelled' ? `Cancel membership ${row.member_code}?` : `Reactivate membership ${row.member_code}?`)) return;
    try {
      await rpc('admin_update_membership_status', { p_membership_id: row.id, p_status: next });
      toast.success(next === 'cancelled' ? 'Membership cancelled.' : 'Membership reactivated.');
      void queryClient.invalidateQueries({ queryKey: ['admin-memberships'] });
    } catch (err) {
      toast.error(friendlyError(err));
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `memberships-${todayIst()}.csv`,
      ['Member code', 'Status', 'Customer', 'Phone', 'Email', 'Plan', 'Balance (minutes)', 'Purchased (minutes)', 'Starts', 'Expires'],
      filtered.map((row) => [
        row.member_code,
        row.status,
        row.customer?.name ?? '',
        row.customer?.phone ?? '',
        row.customer?.email ?? '',
        row.plan?.name ?? '',
        row.balance_minutes,
        row.purchased_minutes,
        formatIstDateTime(row.starts_at),
        formatIstDateTime(row.expires_at),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Memberships"
        description="Activate plans, renew, adjust balances and track every minute deducted. Minutes are deducted at check-in or direct completion."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void membershipsQuery.refetch()} disabled={membershipsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${membershipsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button size="sm" onClick={() => { setDialogError(null); setActivateOpen(true); }}>
              <Plus className="h-4 w-4" /> Activate membership
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="enquiries">Enquiries</TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="space-y-4">
          <div className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search code, name, phone, email or plan…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="sm:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="exhausted">Exhausted</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export
            </Button>
          </div>

          {membershipsQuery.isLoading && <LoadingBlock label="Loading memberships…" />}
          {membershipsQuery.isError && <ErrorBlock message={friendlyError(membershipsQuery.error)} onRetry={() => void membershipsQuery.refetch()} />}
          {membershipsQuery.data && (filtered.length === 0 ? (
            <EmptyBlock
              title="No memberships found"
              description="Activate a plan for a customer to get started."
              action={<Button size="sm" onClick={() => setActivateOpen(true)}><Plus className="h-4 w-4" /> Activate membership</Button>}
            />
          ) : (
            <div className="surface overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Validity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row) => {
                    const expiringSoon =
                      row.status === 'active' && new Date(row.expires_at).getTime() - Date.now() < 7 * 24 * 3600_000;
                    const waExpiring = buildCustomerWhatsAppLink(row.customer?.phone, membershipExpiringMessage(row, settings));
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold">{row.member_code}</p>
                          <p className="mt-0.5 font-medium">{row.customer?.name}</p>
                          <p className="text-xs text-muted-foreground">{row.customer?.phone}</p>
                        </TableCell>
                        <TableCell>
                          <p>{row.plan?.name ?? '—'}</p>
                          <p className="text-xs text-muted-foreground">{row.plan ? formatPaise(row.plan.price_paise) : ''}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{formatDuration(row.balance_minutes)}</p>
                          <p className="text-xs text-muted-foreground">of {formatDuration(row.purchased_minutes)} purchased</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          <p>Until {formatIstDateLong(row.expires_at)}</p>
                          {expiringSoon && waExpiring && (
                            <a href={waExpiring} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-amber-300 hover:underline">
                              <MessageCircle className="h-3 w-3" /> Send expiry reminder
                            </a>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusTone(row.status)}`}>
                            {row.status}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button size="sm" variant="ghost" title="Transaction history" onClick={() => setViewingTx(row)}>
                              <Wallet className="h-3.5 w-3.5" /> Ledger
                            </Button>
                            {row.status !== 'cancelled' && (
                              <>
                                <Button size="sm" variant="ghost" onClick={() => { setRenewMethod('cash'); setRenewReference(''); setRenewNotes(''); setDialogError(null); setRenewing(row); }}>
                                  Renew
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => { setAdjustMode('add'); setAdjustMinutes(''); setAdjustNote(''); setDialogError(null); setAdjusting(row); }}>
                                  <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust
                                </Button>
                              </>
                            )}
                            <Button size="sm" variant="ghost" className={row.status === 'cancelled' ? 'text-emerald-300' : 'text-rose-300'} onClick={() => void toggleMembershipStatus(row)}>
                              {row.status === 'cancelled' ? 'Reactivate' : 'Cancel'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Showing {filtered.length} membership{filtered.length === 1 ? '' : 's'}.</p>
        </TabsContent>

        <TabsContent value="plans">
          <PlansTab />
        </TabsContent>

        <TabsContent value="enquiries">
          <EnquiriesTab plans={plans} />
        </TabsContent>
      </Tabs>

      {/* Activate dialog */}
      <Dialog open={activateOpen} onOpenChange={setActivateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Activate membership</DialogTitle>
            <DialogDescription>Creates the customer if needed, adds plan minutes and records the payment.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="act-name">Customer name</Label>
              <Input id="act-name" value={actName} onChange={(e) => setActName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="act-phone">Mobile number</Label>
              <Input id="act-phone" inputMode="numeric" placeholder="10-digit mobile" value={actPhone} onChange={(e) => setActPhone(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="act-email">Email (optional)</Label>
              <Input id="act-email" type="email" value={actEmail} onChange={(e) => setActEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Plan</Label>
              <Select value={actPlan} onValueChange={setActPlan}>
                <SelectTrigger>
                  <SelectValue placeholder="Select plan" />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name} — {formatPaise(plan.price_paise)} · {formatHoursFromMinutes(plan.minutes)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Payment method</Label>
              <Select value={actMethod} onValueChange={setActMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI (verified manually)</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="act-ref">Payment reference (optional)</Label>
              <Input id="act-ref" value={actReference} onChange={(e) => setActReference(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="act-notes">Notes (optional)</Label>
              <Textarea id="act-notes" rows={2} value={actNotes} onChange={(e) => setActNotes(e.target.value)} />
            </div>
          </div>
          {dialogError && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {dialogError}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setActivateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void activationMutation()} disabled={busy || !plans.length}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Activate plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Renew dialog */}
      <Dialog open={Boolean(renewing)} onOpenChange={(open) => !open && setRenewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renew membership</DialogTitle>
            <DialogDescription>
              {renewing?.member_code} · {renewing?.customer.name} · {renewing?.plan.name}. Adds{' '}
              {renewing ? formatDuration(renewing.plan.minutes) : ''} and extends validity by {renewing?.plan.validity_days} days.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Payment method</Label>
              <Select value={renewMethod} onValueChange={setRenewMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI (verified manually)</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="renew-ref">Payment reference (optional)</Label>
              <Input id="renew-ref" value={renewReference} onChange={(e) => setRenewReference(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="renew-notes">Notes (optional)</Label>
              <Textarea id="renew-notes" rows={2} value={renewNotes} onChange={(e) => setRenewNotes(e.target.value)} />
            </div>
            {dialogError && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {dialogError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRenewing(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void renewMutation()} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Renew membership
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Adjust dialog */}
      <Dialog open={Boolean(adjusting)} onOpenChange={(open) => !open && setAdjusting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust minutes</DialogTitle>
            <DialogDescription>
              {adjusting?.member_code} · {adjusting?.customer.name} · Current balance {adjusting ? formatDuration(adjusting.balance_minutes) : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={adjustMode === 'add' ? 'default' : 'outline'} onClick={() => setAdjustMode('add')}>
                Add minutes
              </Button>
              <Button type="button" size="sm" variant={adjustMode === 'remove' ? 'destructive' : 'outline'} onClick={() => setAdjustMode('remove')}>
                Remove minutes
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="adj-minutes">Minutes</Label>
              <Input id="adj-minutes" type="number" min={1} value={adjustMinutes} onChange={(e) => setAdjustMinutes(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="adj-note">Reason (required)</Label>
              <Input id="adj-note" placeholder="e.g. Goodwill credit, correction…" value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} />
            </div>
            {dialogError && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {dialogError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAdjusting(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void adjustMutation()} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ledger dialog */}
      <Dialog open={Boolean(viewingTx)} onOpenChange={(open) => !open && setViewingTx(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Membership ledger</DialogTitle>
            <DialogDescription>
              {viewingTx?.member_code} · {viewingTx?.customer.name} · Balance {viewingTx ? formatDuration(viewingTx.balance_minutes) : ''}
            </DialogDescription>
          </DialogHeader>
          {transactionsQuery.isLoading && <LoadingBlock />}
          {transactionsQuery.isError && <ErrorBlock message={friendlyError(transactionsQuery.error)} />}
          {transactionsQuery.data && (
            <ul className="max-h-[55vh] space-y-2 overflow-y-auto">
              {transactionsQuery.data.length === 0 && <p className="text-sm text-muted-foreground">No transactions yet.</p>}
              {transactionsQuery.data.map((tx) => (
                <li key={tx.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-sm">
                  <div>
                    <p className="font-medium capitalize">{tx.type}</p>
                    <p className="text-xs text-muted-foreground">{tx.note || '—'}</p>
                    <p className="text-[11px] text-muted-foreground">{formatIstDateTime(tx.created_at)}</p>
                  </div>
                  <div className="text-right">
                    <p className={tx.minutes_delta >= 0 ? 'font-semibold text-emerald-300' : 'font-semibold text-rose-300'}>
                      {tx.minutes_delta >= 0 ? '+' : ''}{formatDuration(Math.abs(tx.minutes_delta))}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Balance {formatDuration(tx.balance_after)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewingTx(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
