import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, Menu } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useSiteData } from '@/hooks/useSiteData';
import { getSettingString } from '@/lib/content';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { to: '/zones', label: 'Setups' },
  { to: '/games', label: 'Games' },
  { to: '/membership', label: 'Memberships' },
  { to: '/showcase', label: 'Showcase' },
  { to: '/contact', label: 'Contact' },
  { to: '/booking/success', label: 'Check booking status' },
];

function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="container flex h-16 items-center gap-5 sm:gap-8">
        <Brand />
        <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => cn(
                'rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                isActive && 'bg-accent text-accent-foreground',
              )}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild size="sm">
            <Link to="/booking">Book a slot <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button size="icon" variant="outline" className="lg:hidden" aria-label="Open menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent className="lg:hidden" aria-describedby={undefined}>
              <SheetTitle>Menu</SheetTitle>
              <nav aria-label="Mobile navigation" className="mt-6 grid gap-2">
                {NAV_LINKS.map(({ to, label }) => (
                  <SheetClose key={to} asChild>
                    <Button asChild variant="ghost" className="justify-start">
                      <NavLink to={to}>{label}</NavLink>
                    </Button>
                  </SheetClose>
                ))}
                <SheetClose asChild>
                  <Button asChild className="mt-3 justify-start">
                    <Link to="/booking">Book a slot</Link>
                  </Button>
                </SheetClose>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

export function PublicLayout({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const { data } = useSiteData();
  const businessName = getSettingString(data?.settings ?? {}, 'business_name', 'Node Gaming Hub');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => { document.title = businessName; }, [businessName]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">
        Skip to content
      </a>
      <Navbar />
      <main id="main" tabIndex={-1} className="flex-1 scroll-mt-20">
        {children ?? <Outlet />}
      </main>
      <footer className="border-t">
        <div className="container flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} {businessName}</span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link className="hover:text-foreground" to="/booking/success">Check booking status</Link>
            <Link className="hover:text-foreground" to="/privacy">Privacy</Link>
            <Link className="hover:text-foreground" to="/terms">Booking terms</Link>
            <Link className="hover:text-foreground" to="/admin/login">Staff login</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function PageHero({ eyebrow, title, subtitle, children }: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="border-b bg-card">
      <div className="container py-10 sm:py-14">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-5xl font-bold uppercase leading-none sm:text-7xl">{title}</h1>
        {subtitle && <p className="mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">{subtitle}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
    </header>
  );
}

export function DataErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <Alert variant="destructive" className="mx-auto max-w-xl">
      <AlertCircle aria-hidden="true" />
      <AlertTitle>Unable to load this page</AlertTitle>
      <AlertDescription>
        {message || 'Check your connection and try again.'}
        {onRetry && <Button className="mt-3 block" variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}

export function EmptyState({ icon, title, description, action }: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Card className="text-center">
      <CardHeader className="items-center">
        {icon && <span className="mb-1 text-primary" aria-hidden="true">{icon}</span>}
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {(description || action) && (
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          {description && <p>{description}</p>}
          {action}
        </CardContent>
      )}
    </Card>
  );
}
