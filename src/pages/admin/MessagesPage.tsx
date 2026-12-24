import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { friendlyError, todayIst } from '@/lib/admin';
import { downloadCsv } from '@/lib/csv';
import { supabase } from '@/lib/supabase';
import { formatIstDateTime } from '@/lib/time';
import { toast } from 'sonner';

interface ContactMessage {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  subject: string | null;
  message: string;
  status: 'new' | 'read' | 'closed';
  created_at: string;
}

const STATUS_TONE: Record<string, string> = {
  new: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  read: 'border-border bg-muted text-muted-foreground',
  closed: 'border-zinc-500/30 bg-zinc-500/15 text-zinc-300',
};

export function MessagesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewing, setViewing] = useState<ContactMessage | null>(null);

  const messagesQuery = useQuery({
    queryKey: ['admin-contact-messages'],
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contact_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(400);
      if (error) throw error;
      return (data ?? []) as ContactMessage[];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = messagesQuery.data ?? [];
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!term) return true;
      return [row.name, row.phone ?? '', row.email ?? '', row.subject ?? '', row.message].some((value) =>
        value.toLowerCase().includes(term),
      );
    });
  }, [messagesQuery.data, search, statusFilter]);

  const updateStatus = async (id: string, status: ContactMessage['status']) => {
    const { error } = await supabase.from('contact_messages').update({ status }).eq('id', id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success('Message updated.');
    void queryClient.invalidateQueries({ queryKey: ['admin-contact-messages'] });
    setViewing((current) => (current && current.id === id ? { ...current, status } : current));
  };

  const exportCsv = () => {
    downloadCsv(
      `contact-messages-${todayIst()}.csv`,
      ['Received (IST)', 'Status', 'Name', 'Phone', 'Email', 'Subject', 'Message'],
      filtered.map((row) => [
        formatIstDateTime(row.created_at),
        row.status,
        row.name,
        row.phone ?? '',
        row.email ?? '',
        row.subject ?? '',
        row.message,
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Inbox"
        description="Contact enquiries from the website."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void messagesQuery.refetch()} disabled={messagesQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${messagesQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" aria-label="Search enquiries" placeholder="Search name, phone, email or message…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="sm:w-40" aria-label="Message status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="new">New</SelectItem>
            <SelectItem value="read">Read</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {messagesQuery.isLoading && <LoadingBlock label="Loading messages…" />}
      {messagesQuery.isError && <ErrorBlock message={friendlyError(messagesQuery.error)} onRetry={() => void messagesQuery.refetch()} />}

      {messagesQuery.data && (filtered.length === 0 ? (
        <EmptyBlock title={search || statusFilter !== 'all' ? 'No matching enquiries' : 'Your inbox is clear'} />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received</TableHead>
                <TableHead>From</TableHead>
                <TableHead>Subject / message</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIstDateTime(row.created_at)}</TableCell>
                  <TableCell>
                    <p className="font-medium">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.phone || row.email || '—'}</p>
                  </TableCell>
                  <TableCell className="max-w-md">
                    <p className="truncate font-medium">{row.subject || 'No subject'}</p>
                    <p className="truncate text-xs text-muted-foreground">{row.message}</p>
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_TONE[row.status]}`}>
                      {row.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setViewing(row)}>
                      <Eye className="h-3.5 w-3.5" /> View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Showing {filtered.length} message{filtered.length === 1 ? '' : 's'}.</p>

      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
           <DialogContent className="admin-workspace">
          <DialogHeader>
            <DialogTitle>{viewing?.subject || 'Contact message'}</DialogTitle>
            <DialogDescription>
              {viewing?.name} · {viewing?.phone || viewing?.email || 'No contact details'} · {viewing ? formatIstDateTime(viewing.created_at) : ''}
            </DialogDescription>
          </DialogHeader>
          {viewing && (
            <>
              <p className="whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-sm leading-relaxed">
                {viewing.message}
              </p>
               <div className="flex flex-wrap gap-2">
                 {viewing.email && <Button size="sm" asChild><a href={`mailto:${viewing.email}`}>Reply by email</a></Button>}
                 {viewing.phone && <Button size="sm" variant="outline" asChild><a href={`tel:${viewing.phone}`}>Call customer</a></Button>}
                <Button size="sm" variant="outline" onClick={() => void updateStatus(viewing.id, 'read')} disabled={viewing.status === 'read'}>
                  Mark as read
                </Button>
                <Button size="sm" variant="outline" onClick={() => void updateStatus(viewing.id, 'closed')} disabled={viewing.status === 'closed'}>
                  Mark as closed
                </Button>
              </div>
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewing(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
