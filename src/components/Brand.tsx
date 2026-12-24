import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export function Brand({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('inline-flex shrink-0 items-center gap-2.5', className)} aria-label="Node Gaming Hub home">
      <span className="grid size-9 place-items-center rounded-sm bg-primary text-primary-foreground" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-6" fill="currentColor">
          <path d="M4 19V5h3.5l9 9V5H20v14h-3.5l-9-9v9Z" />
        </svg>
      </span>
    </Link>
  );
}
