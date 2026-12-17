import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeIndianRupee,
  CalendarDays,
  CreditCard,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Mail,
  LogOut,
  Menu,
  MonitorCog,
  ScrollText,
  Settings,
  ShieldAlert,
  Ticket,
  Trophy,
  UserCog,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

export interface AdminNavItem {
  to: string;
  label: string;
  icon: ReactNode;
  ownerOnly?: boolean;
  end?: boolean;
}

export const ADMIN_NAV: { group: string; items: AdminNavItem[] }[] = [
  {
    group: 'Operations',
    items: [
      { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
      { to: '/admin/bookings', label: 'Bookings', icon: <Ticket className="h-4 w-4" /> },
      { to: '/admin/calendar', label: 'Calendar', icon: <CalendarDays className="h-4 w-4" /> },
      { to: '/admin/memberships', label: 'Memberships', icon: <Wallet className="h-4 w-4" /> },
      { to: '/admin/customers', label: 'Customers', icon: <UsersRound className="h-4 w-4" /> },
      { to: '/admin/payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" /> },
      { to: '/admin/messages', label: 'Messages', icon: <Mail className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Configuration',
    items: [
      { to: '/admin/zones', label: 'Zones & resources', icon: <MonitorCog className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/pricing', label: 'Pricing & offers', icon: <BadgeIndianRupee className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/content', label: 'Website content', icon: <FileText className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/gallery', label: 'Gallery', icon: <ImageIcon className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/events', label: 'Events', icon: <Trophy className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/hours', label: 'Hours & settings', icon: <Settings className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/staff', label: 'Staff', icon: <UserCog className="h-4 w-4" />, ownerOnly: true },
      { to: '/admin/audit', label: 'Audit logs', icon: <ScrollText className="h-4 w-4" />, ownerOnly: true },
    ],
  },
];

export function AdminLayout() {
  const { session, profile, loading, profileLoading, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isOwner = profile?.role === 'owner';

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading admin…
      </div>
    );
  }

  if (!session) return <Navigate to="/admin/login" replace />;

  if (profileLoading && !profile) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your profile…
      </div>
    );
  }

  if (!profile || !profile.is_active) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <div className="surface max-w-md p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-xl font-bold">Access not available</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {profile
              ? 'Your staff account has been deactivated. Contact the hub owner.'
              : 'No staff profile is linked to this account. Contact the hub owner.'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="outline" asChild>
              <a href="/">Back to website</a>
            </Button>
            <Button
              onClick={() => {
                void signOut().then(() => navigate('/admin/login'));
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const handleSignOut = async () => {
    await signOut();
    navigate('/admin/login');
  };

  const nav = ADMIN_NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.ownerOnly || isOwner),
  })).filter((group) => group.items.length > 0);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-white/[0.06] px-5">
        <Brand />
        <button
          type="button"
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/5 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Admin navigation">
        {nav.map((group) => (
          <div key={group.group}>
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
              {group.group}
            </p>
            <div className="mt-2 space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary/15 text-violet-200'
                        : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground',
                    )
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/[0.06] p-4">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <p className="truncate text-sm font-medium">{profile.full_name || profile.email}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{profile.email}</p>
          <span
            className={cn(
              'mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
              isOwner
                ? 'border-primary/30 bg-primary/15 text-violet-200'
                : 'border-secondary/30 bg-secondary/10 text-cyan-200',
            )}
          >
            {profile.role}
          </span>
        </div>
        <Button variant="ghost" size="sm" className="mt-2 w-full justify-start" onClick={() => void handleSignOut()}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/[0.06] bg-card/60 lg:block">
        {sidebar}
      </aside>

      {/* Mobile sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-white/10 bg-card">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-white/[0.06] bg-background/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-xl border border-white/10 p-2 text-foreground lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm text-muted-foreground">Admin console</span>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href="/" target="_blank" rel="noreferrer">
              View website
            </a>
          </Button>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function RequireOwner({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  if (profile?.role !== 'owner') {
    return (
      <div className="surface mx-auto max-w-lg p-8 text-center">
        <ShieldAlert className="mx-auto h-9 w-9 text-amber-400" />
        <h1 className="mt-4 font-display text-xl font-bold">Owner access required</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This section is restricted to the hub owner. Ask the owner if you need a change made here.
        </p>
        <Button asChild variant="outline" className="mt-5">
          <NavLink to="/admin">Back to dashboard</NavLink>
        </Button>
      </div>
    );
  }
  return <>{children}</>;
}
