import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="container flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="mt-3 text-5xl font-bold uppercase">Page not found</h1>
      <p className="mt-3 max-w-md text-muted-foreground">
        This page may have moved or been removed.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Button asChild>
          <Link to="/">Back to home</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/booking">Book a slot</Link>
        </Button>
      </div>
    </div>
  );
}
