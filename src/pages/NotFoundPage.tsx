import { Link } from 'react-router-dom';
import { Gamepad2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="container flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-primary/15 text-violet-300 ring-1 ring-primary/30">
        <Gamepad2 className="h-8 w-8" />
      </div>
      <p className="eyebrow mt-6">Error 404</p>
      <h1 className="mt-3 font-display text-4xl font-bold">Game over — page not found</h1>
      <p className="mt-3 max-w-md text-muted-foreground">
        The page you are looking for does not exist or has been moved. Let&apos;s get you back in the game.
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
