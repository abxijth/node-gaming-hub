import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Pencil, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { friendlyError, rpc, todayIst } from '@/lib/admin';
import { downloadCsv } from '@/lib/csv';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import type { Customer } from '@/lib/types';
import { toast } from 'sonner';

export function CustomersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const customersQuery = useQuery({
    queryKey: ['admin-customers'],
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('customers')
        .select('id, name, phone, email, notes, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (err) throw err;
      return (data ?? []) as Customer[];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = customersQuery.data ?? [];
    if (!term) return rows;
    return rows.filter((row) =>
      [row.name, row.phone ?? '', row.email ?? '', row.notes ?? ''].some((v) => v.toLowerCase().includes(term)),
    );
  }, [customersQuery.data, search]);

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setName(customer.name);
    setEmail(customer.email ?? '');
    setNotes(customer.notes ?? '');
    setError(null);
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await rpc('admin_update_customer', {
        p_customer_id: editing.id,
        p_payload: { name: name.trim(), email: email.trim(), notes: notes.trim() },
      });
      toast.success('Customer updated.');
      void queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      setEditing(null);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `customers-${todayIst()}.csv`,
      ['Name', 'Phone', 'Email', 'Notes', 'Created at (IST)', 'Updated at (IST)'],
      filtered.map((row) => [
        row.name,
        row.phone ?? '',
        row.email ?? '',
        row.notes ?? '',
        formatIstDateTime(row.created_at),
        formatIstDateTime(row.updated_at),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Customers"
        description="Find a customer and open their bookings or payment records."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void customersQuery.refetch()} disabled={customersQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${customersQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" aria-label="Find a customer" placeholder="Search name, phone, email or notes…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {customersQuery.isLoading && <LoadingBlock label="Loading customers…" />}
      {customersQuery.isError && <ErrorBlock message={friendlyError(customersQuery.error)} onRetry={() => void customersQuery.refetch()} />}

      {!customersQuery.isLoading && !customersQuery.isError && (
        filtered.length === 0 ? (
          <EmptyBlock title="No customers found" description={search ? 'Try a different search.' : 'Customers appear here after their first booking or membership.'} />
        ) : (
          <div className="surface overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>Last updated</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                     <TableCell><button type="button" className="text-left font-medium hover:underline" onClick={() => openEdit(row)}>{row.name}</button></TableCell>
                    <TableCell className="whitespace-nowrap">{row.phone ?? '—'}</TableCell>
                    <TableCell>{row.email ?? '—'}</TableCell>
                    <TableCell className="max-w-[240px]">
                      <p className="truncate text-xs text-muted-foreground" title={row.notes ?? ''}>
                        {row.notes || '—'}
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIstDateTime(row.updated_at)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(row)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      )}
      <p className="text-xs text-muted-foreground">Showing {filtered.length} customer{filtered.length === 1 ? '' : 's'}.</p>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
         <DialogContent className="admin-workspace">
          <DialogHeader>
             <DialogTitle>{editing?.name ?? 'Customer'}</DialogTitle>
            <DialogDescription>{editing?.phone ?? ''}</DialogDescription>
           </DialogHeader>
           {editing && <div className="flex flex-wrap gap-2 border-b pb-3">
             <Button asChild size="sm" variant="outline"><Link to={`/admin/bookings?view=all&q=${encodeURIComponent(editing.phone || editing.name)}`}>Booking history</Link></Button>
             <Button asChild size="sm" variant="outline"><Link to={`/admin/payments?view=history&q=${encodeURIComponent(editing.phone || editing.name)}`}>Payment history</Link></Button>
           </div>}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cu-name">Name</Label>
              <Input id="cu-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cu-email">Email</Label>
              <Input id="cu-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cu-notes">Internal notes</Label>
              <Textarea id="cu-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            {error && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {error}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
