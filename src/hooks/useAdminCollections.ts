import { useQuery } from '@tanstack/react-query';
import { rpc, todayIst } from '@/lib/admin';

interface DailyCollections {
  total_paise: number;
  count: number;
  methods: { method: string; amount_paise: number; payment_count: number }[];
}

export function useAdminCollections(date = todayIst()) {
  return useQuery({
    queryKey: ['admin-collections', date],
    queryFn: () => rpc<DailyCollections>('admin_daily_collections', { p_date: date }),
    refetchInterval: 30_000,
  });
}
