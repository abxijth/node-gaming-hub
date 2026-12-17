import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import type { AuditLog } from '@/lib/types';

const ENTITY_LABELS: Record<string, string> = {
  zones: 'Zones',
  zone_durations: 'Session pricing',
  resources: 'Stations',
  plans: 'Membership plans',
  promotions: 'Offers',
  events: 'Events',
  gallery_items: 'Gallery',
  opening_hours: 'Opening hours',
  closures: 'Closures',
  profiles: 'Staff',
  site_content: 'Website content',
  settings: 'Settings',
};

export function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');
  const [viewing, setViewing] = useState<AuditLog | null>(null);

  const logsQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as AuditLog[];
    },
  });

  const allLogs = logsQuery.data ?? [];

  const entityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const log of allLogs) set.add(log.entity_type);
    return Array.from(set).sort();
  }, [allLogs]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allLogs.filter((log) => {
      if (entityFilter !== 'all' && log.entity_type !== entityFilter) return false;
      if (!term) return true;
      return [
        log.action,
        log.actor_email ?? '',
        log.entity_type,
        log.entity_id ?? '',
        log.details ? JSON.stringify(log.details) : '',
      ].some((value) => value.toLowerCase().includes(term));
    });
  }, [allLogs, search, entityFilter]);

  const exportCsv = () => {
    downloadCsv(
      `audit-logs-${todayIst()}.csv`,
      ['Timestamp (IST)', 'Actor', 'Action', 'Entity type', 'Entity ID', 'Details'],
      filtered.map((log) => [
        formatIstDateTime(log.created_at),
        log.actor_email ?? 'system',
        log.action,
        log.entity_type,
        log.entity_id ?? '',
        log.details ? JSON.stringify(log.details) : '',
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Audit logs"
        description="A record of important changes made in the admin console, including configuration edits, staff changes, payments and membership operations."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void logsQuery.refetch()} disabled={logsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${logsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search action, actor, entity or details…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={entityFilter} onValueChange={setEntityFilter}>
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entity types</SelectItem>
            {entityTypes.map((type) => (
              <SelectItem key={type} value={type}>
                {ENTITY_LABELS[type] ?? type}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {logsQuery.isLoading && <LoadingBlock label="Loading audit logs…" />}
      {logsQuery.isError && <ErrorBlock message={friendlyError(logsQuery.error)} onRetry={() => void logsQuery.refetch()} />}

      {logsQuery.data && (filtered.length === 0 ? (
        <EmptyBlock title="No audit entries found" description="Changes to configuration, bookings and payments will appear here." />
      ) : (
        <div className="surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIstDateTime(log.created_at)}</TableCell>
                  <TableCell className="text-xs">{log.actor_email || <span className="text-muted-foreground">system / public</span>}</TableCell>
                  <TableCell>
                    <span className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[11px]">{log.action}</span>
                  </TableCell>
                  <TableCell className="text-xs">
                    <p>{ENTITY_LABELS[log.entity_type] ?? log.entity_type}</p>
                    {log.entity_id && <p className="max-w-[150px] truncate font-mono text-[10px] text-muted-foreground">{log.entity_id}</p>}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setViewing(log)} disabled={!log.details}>
                      <Eye className="h-3.5 w-3.5" /> View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Showing {filtered.length} of {allLogs.length} most recent entries (latest 500 loaded).
      </p>

      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{viewing?.action}</DialogTitle>
            <DialogDescription>
              {viewing ? `${viewing.actor_email || 'system / public'} · ${formatIstDateTime(viewing.created_at)} · ${viewing.entity_type}${viewing.entity_id ? ` #${viewing.entity_id}` : ''}` : ''}
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-[55vh] overflow-auto rounded-xl border border-white/[0.07] bg-background/60 p-4 text-xs leading-relaxed text-muted-foreground">
            {viewing?.details ? JSON.stringify(viewing.details, null, 2) : 'No details recorded.'}
          </pre>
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
