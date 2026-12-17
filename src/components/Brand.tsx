import { Link } from 'react-router-dom';
import { Gamepad2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Brand({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2.5', className)} aria-label="Node Gaming Hub home">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-violet-300 ring-1 ring-primary/30 transition-colors group-hover:bg-primary/25">
        <Gamepad2 className="h-5 w-5" />
      </span>
      {!compact && (
        <span className="font-display text-[15px] font-bold tracking-[0.12em] text-foreground">
          NODE<span className="text-secondary">//</span>GAMING HUB
        </span>
      )}
    </Link>
  );
}
