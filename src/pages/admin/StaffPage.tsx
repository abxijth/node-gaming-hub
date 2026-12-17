import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Loader2, Pencil, Plus, RefreshCw, ShieldCheck, UserCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { useAuth } from '@/hooks/useAuth';
import { friendlyError } from '@/lib/admin';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import type { Profile } from '@/lib/types';
import { toast } from 'sonner';

async function staffRequest<T>(accessToken: string | undefined, body: Record<string, unknown>): Promise<T> {
  if (!accessToken) throw new Error('Your session has expired. Please sign in again.');
  let response: Response;
  try {
    response = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let payload: { error?: { message?: string }; [key: string]: unknown } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    // ignore non-JSON
  }
  if (!response.ok) {
    throw new Error(payload.error?.message || 'Could not complete the request.');
  }
  return payload as T;
}

function AddStaffDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'staff' | 'owner'>('staff');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFullName('');
    setEmail('');
    setPassword('');
    setRole('staff');
    setError(null);
  }, [open]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!fullName.trim()) throw new Error('Enter a name.');
      if (!email.trim()) throw new Error('Enter an email address.');
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      await staffRequest(session?.access_token, {
        action: 'create',
        email: email.trim().toLowerCase(),
        password,
        full_name: fullName.trim(),
        role,
      });
      toast.success('Staff account created. Share the email and temporary password securely.');
      void queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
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
          <DialogTitle>Add staff account</DialogTitle>
          <DialogDescription>
            Creates a login that can access the admin console. Staff can manage bookings, customers, memberships and payments.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="staff-name">Full name</Label>
            <Input id="staff-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-email">Email</Label>
            <Input id="staff-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-pass">Temporary password</Label>
            <Input id="staff-pass" type="text" autoComplete="off" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">Share this securely. You can reset it any time from this page.</p>
          </div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={(value) => setRole(value as 'staff' | 'owner')}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="staff">Staff — day-to-day operations</SelectItem>
                <SelectItem value="owner">Owner — full access including settings & staff</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditStaffDialog({
  target,
  onOpenChange,
}: {
  target: Profile | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { session, refreshProfile, user } = useAuth();
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'owner' | 'staff'>('staff');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setFullName(target.full_name ?? '');
    setRole(target.role);
    setIsActive(target.is_active);
    setError(null);
  }, [target]);

  const isSelf = target?.id === user?.id;

  const save = async () => {
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      if (!fullName.trim()) throw new Error('Enter a name.');
      await staffRequest(session?.access_token, {
        action: 'update',
        user_id: target.id,
        full_name: fullName.trim(),
        role,
        is_active: isActive,
      });
      toast.success('Staff member updated.');
      void queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      if (isSelf) await refreshProfile();
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit staff member</DialogTitle>
          <DialogDescription>{target?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-name">Full name</Label>
            <Input id="edit-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={(value) => setRole(value as 'owner' | 'staff')} disabled={isSelf}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="staff">Staff</SelectItem>
                <SelectItem value="owner">Owner</SelectItem>
              </SelectContent>
            </Select>
            {isSelf && <p className="text-xs text-muted-foreground">You cannot change your own role or deactivate your own account.</p>}
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5">
            <div>
              <Label htmlFor="edit-active">Account active</Label>
              <p className="text-xs text-muted-foreground">Deactivated staff cannot access the admin console.</p>
            </div>
            <Switch id="edit-active" checked={isActive} onCheckedChange={setIsActive} disabled={isSelf} />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  target,
  onOpenChange,
}: {
  target: Profile | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { session } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setPassword('');
    setConfirm('');
    setError(null);
  }, [target]);

  const save = async () => {
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      if (password !== confirm) throw new Error('Passwords do not match.');
      await staffRequest(session?.access_token, {
        action: 'reset_password',
        user_id: target.id,
        password,
      });
      toast.success('Password reset. Share the new password securely with the staff member.');
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>{target?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-pass">New password</Label>
            <Input id="reset-pass" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reset-confirm">Confirm new password</Label>
            <Input id="reset-confirm" type="text" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Reset password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function StaffPage() {
  const { session } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [resetting, setResetting] = useState<Profile | null>(null);

  const profilesQuery = useQuery({
    queryKey: ['admin-staff'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, role, is_active, created_at')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
    enabled: Boolean(session),
  });

  const profiles = profilesQuery.data ?? [];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Staff management"
        description="Create owner and staff logins, reset passwords and deactivate access. Staff accounts can manage operations but cannot change configuration, pricing or staff."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void profilesQuery.refetch()} disabled={profilesQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${profilesQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add staff
            </Button>
          </>
        }
      />

      <div className="surface flex items-start gap-3 border-secondary/20 p-4 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
        <p>
          <span className="font-medium text-foreground">Owner vs staff:</span> Owners manage zones, pricing, website content, gallery, events, hours, settings, staff and can view audit logs. Staff can confirm and manage bookings, walk-ins, customers, memberships, payments, event registrations and messages. Permissions are enforced by the database and API, not just hidden in the interface.
        </p>
      </div>

      {profilesQuery.isLoading && <LoadingBlock label="Loading staff…" />}
      {profilesQuery.isError && <ErrorBlock message={friendlyError(profilesQuery.error)} onRetry={() => void profilesQuery.refetch()} />}

      {profilesQuery.data && (profiles.length === 0 ? (
        <EmptyBlock
          title="No profiles found"
          description="Run the owner seed script to create the first owner account."
          action={
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add staff
            </Button>
          }
        />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((profile) => (
                <TableRow key={profile.id}>
                  <TableCell>
                    <p className="font-medium">{profile.full_name || '—'}</p>
                    <p className="text-xs text-muted-foreground">{profile.email}</p>
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                      profile.role === 'owner'
                        ? 'border-primary/30 bg-primary/15 text-violet-200'
                        : 'border-secondary/30 bg-secondary/10 text-cyan-200'
                    }`}>
                      {profile.role === 'owner' && <ShieldCheck className="h-3 w-3" />}
                      {profile.role}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      profile.is_active
                        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                    }`}>
                      {profile.is_active ? 'Active' : 'Deactivated'}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {profile.created_at ? formatIstDateTime(profile.created_at) : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(profile)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setResetting(profile)}>
                      <KeyRound className="h-3.5 w-3.5" /> Reset password
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <UserCog className="h-3.5 w-3.5" /> {profiles.length} account{profiles.length === 1 ? '' : 's'}. At least one active owner is always required.
      </p>

      <AddStaffDialog open={addOpen} onOpenChange={setAddOpen} />
      <EditStaffDialog target={editing} onOpenChange={(open) => !open && setEditing(null)} />
      <ResetPasswordDialog target={resetting} onOpenChange={(open) => !open && setResetting(null)} />
    </div>
  );
}
