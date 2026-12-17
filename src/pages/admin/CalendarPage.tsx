import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError, todayIst } from '@/lib/admin';
import { addDaysToDateKey, dateKeyToLong, dayOfWeekForDateKey, formatIstTime, minutesToTimeLabel, todayIstKey } from '@/lib/time';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { BookingStatus } from '@/lib/types';

interface CalendarBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  customer_name: string;
  starts_at: string;
  ends_at: string;
  players: number;
  booking_resources: { resource_id: string; is_active: boolean }[];
}

interface CalendarClosure {
  id: string;
  title: string;
  time_range: string;
  resource_id: string | null;
  zone_id: string | null;
}

function parseRange(range: string): [number, number] {
  const inner = range.replace(/^[[(]/, '').replace(/[\])]$/, '');
  const parts = inner.split(',');
  const parse = (value: string | undefined) => {
    if (!value) return NaN;
    const cleaned = value.trim().replace(/^"|"$/g, '').replace(' ', 'T');
    return new Date(cleaned).getTime();
  };
  return [parse(parts[0]), parse(parts[1])];
}

const STATUS_BLOCK: Record<string, string> = {
  pending: 'border-amber-400/50 bg-amber-500/20 text-amber-100',
  confirmed: 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100',
  checked_in: 'border-violet-400/60 bg-violet-500/25 text-violet-100',
  completed: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100',
};

export function CalendarPage() {
  const { data: site } = useSiteData();
  const [dateKey, setDateKey] = useState(() => todayIst());
  const [zoom, setZoom] = useState(false);

  const dayBounds = useMemo(() => {
    const start = new Date(`${dateKey}T00:00:00+05:30`);
    const end = new Date(`${dateKey}T23:59:59.999+05:30`);
    return { start, end };
  }, [dateKey]);

  const dayOfWeek = dayOfWeekForDateKey(dateKey);
  const hours = site?.openingHours.find((row) => row.day_of_week === dayOfWeek);
  const timelineStart = hours && !hours.is_closed ? hours.open_minute : 0;
  const timelineEnd = hours && !hours.is_closed ? hours.close_minute : 1440;

  const bookingsQuery = useQuery({
    queryKey: ['admin-calendar', dateKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('bookings')
        .select('id, reference, status, customer_name, starts_at, ends_at, players, booking_resources(resource_id, is_active)')
        .in('status', ['pending', 'confirmed', 'checked_in', 'completed'])
        .lt('starts_at', dayBounds.end.toISOString())
        .gt('ends_at', dayBounds.start.toISOString())
        .order('starts_at');
      if (error) throw error;
      return (data ?? []) as unknown as CalendarBooking[];
    },
    refetchInterval: 60_000,
  });

  const closuresQuery = useQuery({
    queryKey: ['admin-calendar-closures', dateKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('closures')
        .select('id, title, time_range, resource_id, zone_id')
        .eq('is_active', true)
        .lt('time_range', dayBounds.end.toISOString())
        .gt('time_range', dayBounds.start.toISOString());
      if (error) throw error;
      return (data ?? []) as unknown as CalendarClosure[];
    },
  });

  const zones = site?.zones ?? [];
  const hourMarks = useMemo(() => {
    const marks: number[] = [];
    for (let minute = timelineStart; minute <= timelineEnd; minute += 60) marks.push(minute);
    return marks;
  }, [timelineStart, timelineEnd]);

  const trackMinutes = Math.max(timelineEnd - timelineStart, 1);
  const hourWidth = zoom ? 120 : 76;
  const trackWidth = Math.max((trackMinutes / 60) * hourWidth, 500);

  const minutesFromStart = (iso: string) => {
    const startMs = new Date(`${dateKey}T00:00:00+05:30`).getTime();
    return (new Date(iso).getTime() - startMs) / 60000 - timelineStart;
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Resource calendar"
        description="See every station’s sessions across the day. Each booking block is linked to its booking record."
        actions={
          <Button variant="outline" size="sm" onClick={() => void bookingsQuery.refetch()} disabled={bookingsQuery.isFetching}>
            <RefreshCw className={`h-4 w-4 ${bookingsQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      <div className="surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setDateKey(addDaysToDateKey(dateKey, -1))} aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-[190px] text-center">
            <p className="font-display font-semibold">{dateKeyToLong(dateKey)}</p>
            <p className="text-xs text-muted-foreground">Times in IST</p>
          </div>
          <Button variant="outline" size="icon" onClick={() => setDateKey(addDaysToDateKey(dateKey, 1))} aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </Button>
          {dateKey !== todayIstKey() && (
            <Button variant="ghost" size="sm" onClick={() => setDateKey(todayIstKey())}>
              Today
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateKey}
            onChange={(e) => e.target.value && setDateKey(e.target.value)}
            className="h-9 rounded-lg border border-white/10 bg-background/60 px-3 text-sm [color-scheme:dark]"
            aria-label="Jump to date"
          />
          <Button variant="outline" size="sm" onClick={() => setZoom((z) => !z)}>
            {zoom ? 'Compact view' : 'Zoom in'}
          </Button>
        </div>
      </div>

      {hours?.is_closed && (
        <div className="surface border-amber-500/25 p-4 text-sm text-amber-100">
          The venue is marked closed on {dateKeyToLong(dateKey)}. Showing any existing bookings below.
        </div>
      )}

      {bookingsQuery.isLoading && <LoadingBlock label="Loading calendar…" />}
      {(bookingsQuery.isError || closuresQuery.isError) && (
        <ErrorBlock
          message={friendlyError(bookingsQuery.error ?? closuresQuery.error)}
          onRetry={() => {
            void bookingsQuery.refetch();
            void closuresQuery.refetch();
          }}
        />
      )}

      {site && !bookingsQuery.isLoading && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-amber-400/50 bg-amber-500/20" /> Pending</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-cyan-400/50 bg-cyan-500/20" /> Confirmed</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-violet-400/60 bg-violet-500/25" /> Checked in</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-emerald-400/40 bg-emerald-500/15" /> Completed</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-rose-400/50 bg-rose-500/15" /> Closure</span>
          </div>

          {zones.length === 0 && <EmptyBlock title="No active zones" description="Add zones and resources to see the calendar." />}

          {zones.map((zone) => {
            const resources = zone.resources ?? [];
            return (
              <div key={zone.id} className="surface overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] p-4">
                  <div>
                    <h2 className="font-semibold">{zone.name}</h2>
                    <p className="text-xs text-muted-foreground">{resources.length} station{resources.length === 1 ? '' : 's'}</p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to={`/admin/bookings?date=${dateKey}&status=all`}>Bookings on this day</Link>
                  </Button>
                </div>
                {resources.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">No active resources in this zone.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <div style={{ minWidth: trackWidth + 130 }}>
                      {/* Hour header */}
                      <div className="flex border-b border-white/[0.06]">
                        <div className="sticky left-0 z-10 w-[130px] shrink-0 bg-card/95 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">
                          Station
                        </div>
                        <div className="relative" style={{ width: trackWidth, height: 30 }}>
                          {hourMarks.map((minute) => (
                            <span
                              key={minute}
                              className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap text-[10px] text-muted-foreground"
                              style={{ left: ((minute - timelineStart) / trackMinutes) * trackWidth }}
                            >
                              {minutesToTimeLabel(minute)}
                            </span>
                          ))}
                        </div>
                      </div>

                      {resources.map((resource) => {
                        const rowBookings = (bookingsQuery.data ?? []).filter((b) =>
                          b.booking_resources.some((r) => r.resource_id === resource.id),
                        );
                        const rowClosures = (closuresQuery.data ?? []).filter(
                          (c) => c.resource_id === resource.id || (c.resource_id === null && (c.zone_id === null || c.zone_id === zone.id)),
                        );
                        return (
                          <div key={resource.id} className="flex border-b border-white/[0.04] last:border-0">
                            <div className="sticky left-0 z-10 flex w-[130px] shrink-0 flex-col justify-center bg-card/95 px-3 py-3 backdrop-blur">
                              <span className="font-mono text-xs font-semibold">{resource.code}</span>
                              <span className="truncate text-[10px] text-muted-foreground">{resource.name}</span>
                            </div>
                            <div
                              className="relative h-[58px] bg-[linear-gradient(to_right,rgba(255,255,255,0.045)_1px,transparent_1px)]"
                              style={{
                                width: trackWidth,
                                backgroundSize: `${(60 / trackMinutes) * trackWidth}px 100%`,
                              }}
                            >
                              {rowClosures.map((closure) => {
                                const [rangeStart, rangeEnd] = parseRange(closure.time_range);
                                const dayStartMs = new Date(`${dateKey}T00:00:00+05:30`).getTime();
                                const startMin = Math.max((rangeStart - dayStartMs) / 60000 - timelineStart, 0);
                                const endMin = Number.isFinite(rangeEnd)
                                  ? Math.min((rangeEnd - dayStartMs) / 60000 - timelineStart, trackMinutes)
                                  : trackMinutes;
                                const left = (startMin / trackMinutes) * trackWidth;
                                const width = Math.max(((Math.max(endMin, startMin) - startMin) / trackMinutes) * trackWidth, 8);
                                return (
                                  <div
                                    key={closure.id}
                                    className="absolute top-2 h-[42px] overflow-hidden rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] text-rose-100"
                                    style={{ left, width }}
                                    title={`Closure: ${closure.title}`}
                                  >
                                    {closure.title}
                                  </div>
                                );
                              })}
                              {rowBookings.map((booking) => {
                                const startMin = Math.max(minutesFromStart(booking.starts_at), 0);
                                const endMin = Math.min(minutesFromStart(booking.ends_at), trackMinutes);
                                const left = (startMin / trackMinutes) * trackWidth;
                                const width = Math.max(((endMin - startMin) / trackMinutes) * trackWidth, 10);
                                return (
                                  <Link
                                    key={booking.id}
                                    to={`/admin/bookings?date=${dateKey}&status=all`}
                                    className={cn(
                                      'absolute top-2 flex h-[42px] flex-col justify-center overflow-hidden rounded-lg border px-2 py-1 text-[10px] leading-tight transition-opacity hover:opacity-85',
                                      STATUS_BLOCK[booking.status] ?? 'border-white/20 bg-white/10 text-foreground',
                                    )}
                                    style={{ left, width }}
                                    title={`${booking.reference} · ${booking.customer_name} · ${booking.players} players · ${formatIstTime(booking.starts_at)}`}
                                  >
                                    <span className="truncate font-semibold">{booking.customer_name}</span>
                                    <span className="truncate opacity-80">
                                      {formatIstTime(booking.starts_at)} · {booking.players}p · {booking.reference}
                                    </span>
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
