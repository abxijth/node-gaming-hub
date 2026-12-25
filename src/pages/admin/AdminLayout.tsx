import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LoadingBlock } from '@/components/admin/ui';
import { WalkInSheet } from '@/components/admin/WalkInSheet';
import { useAuth } from '@/hooks/useAuth';
import { friendlyError } from '@/lib/admin';
import { cn } from '@/lib/utils';

const sections = [
  { label: 'Reception', pages: [{ path: '/admin', label: 'Reception' }] },
  { label: 'Sessions', pages: [
    { path: '/admin/bookings', label: 'Bookings' },
    { path: '/admin/calendar', label: 'Calendar' },
  ] },
  { label: 'Payments', pages: [{ path: '/admin/payments', label: 'Payments' }] },
  { label: 'People', pages: [
    { path: '/admin/memberships', label: 'Memberships' },
    { path: '/admin/customers', label: 'Customers' },
  ] },
  { label: 'Inbox', pages: [{ path: '/admin/messages', label: 'Inbox' }] },
  { label: 'Settings', ownerOnly: true, pages: [
    { path: '/admin/zones', label: 'Equipment' },
    { path: '/admin/pricing', label: 'Rates & offers' },
    { path: '/admin/games', label: 'Games' },
    { path: '/admin/hours', label: 'Hours & rules' },
    { path: '/admin/content', label: 'Website' },
    { path: '/admin/showcase', label: 'Showcase' },
    { path: '/admin/staff', label: 'Staff access' },
    { path: '/admin/audit', label: 'Audit log' },
  ] },
];

export function AdminLayout() {
  const { session, profile, loading, profileLoading, signOut } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();

  if (loading || (session && profileLoading && !profile)) {
    return <div className="admin-workspace mx-auto max-w-sm py-16"><LoadingBlock label="Opening the workspace…" /></div>;
  }
  if (!session) return <Navigate to="/admin/login" replace />;

  const handleSignOut = async () => {
    try {
      await signOut();
      client.clear();
      navigate('/admin/login');
    } catch (error) {
      toast.error(friendlyError(error, 'Could not sign out.'));
    }
  };

  if (!profile?.is_active) {
    return (
      <div className="admin-workspace mx-auto max-w-lg space-y-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Access not available</h1>
        <p className="text-sm text-muted-foreground">Ask the lounge owner to check your staff access.</p>
        <Button variant="outline" onClick={() => void handleSignOut()}>Sign out</Button>
      </div>
    );
  }

  const allowed = sections.filter((section) => !section.ownerOnly || profile.role === 'owner');
  const current = allowed.find((section) => section.pages.some((page) => page.path === pathname));
  const queries = new URLSearchParams(search);
  queries.set('new', '1');
  const walkInOpen = new URLSearchParams(search).get('new') === '1';
  const closeWalkIn = () => {
    queries.delete('new');
    navigate({ pathname, search: queries.toString() }, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="admin-workspace min-h-dvh bg-background text-foreground">
      <a href="#workspace-main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-primary focus:p-3 focus:text-primary-foreground">
        Skip to workspace
      </a>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 px-4 sm:px-7">
          <Link to="/admin" aria-label="Node Gaming Hub reception" className="flex h-14 shrink-0 items-center gap-2.5">
            <img src="/favicon.svg" alt="" width={27} height={27} />
            <span className="hidden text-sm font-semibold xl:inline">Node Gaming Hub</span>
          </Link>
          <nav aria-label="Admin navigation" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-1">
            {allowed.map(({ label, pages }) => {
              const active = current?.label === label;
              return (
                <Link key={label} to={pages[0].path} aria-current={active ? 'page' : undefined}
                  className={cn('flex h-12 shrink-0 items-center border-b-2 border-transparent px-2.5 text-sm font-medium hover:text-foreground sm:h-14',
                    active ? 'border-primary text-foreground' : 'text-muted-foreground')}>
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild size="sm"><Link to={`${pathname}?${queries}`}>New walk-in</Link></Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" aria-label="Account menu">
                  <span className="hidden max-w-32 truncate md:inline">{profile.full_name || profile.email}</span>
                  <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="capitalize">{profile.role} account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><a href="/" target="_blank" rel="noreferrer">View website</a></DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleSignOut()}>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {current && current.pages.length > 1 && (
          <nav aria-label={`${current.label} navigation`} className="mx-auto flex max-w-[1600px] flex-wrap gap-1 border-t px-4 py-2 sm:px-7">
            {current.pages.map(({ path, label }) => (
              <NavLink key={path} to={path} end className={({ isActive }) => cn(
                'rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground',
                isActive && 'bg-accent font-medium text-accent-foreground',
              )}>{label}</NavLink>
            ))}
          </nav>
        )}
      </header>
      <main id="workspace-main" tabIndex={-1} className="mx-auto max-w-[1600px] px-4 py-5 sm:px-7">
        <Outlet />
      </main>
      {walkInOpen && <WalkInSheet open onOpenChange={(open) => { if (!open) closeWalkIn(); }} />}
    </div>
  );
}

export function RequireOwner({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  if (profile?.role === 'owner') return <>{children}</>;
  return (
    <section className="mx-auto max-w-lg space-y-3 border-b py-12">
      <h1 className="text-2xl font-semibold">Owner access required</h1>
      <p className="text-sm text-muted-foreground">An owner can change these settings.</p>
      <Button asChild variant="outline"><Link to="/admin">Back to reception</Link></Button>
    </section>
  );
}
