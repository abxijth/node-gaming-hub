import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Clock, Instagram, Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/Brand';
import { useSiteData } from '@/hooks/useSiteData';
import { getFooter, getSettingString } from '@/lib/content';
import { getOpenStatus, openingHoursSummary } from '@/lib/time';
import type { OpeningHourRow } from '@/lib/types';
import { cn } from '@/lib/utils';
import { toWhatsAppNumber } from '@/lib/whatsapp';

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/zones', label: 'Zones' },
  { to: '/membership', label: 'Membership' },
  { to: '/events', label: 'Events' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/contact', label: 'Contact' },
];

export function OpenStatusPill({ openingHours }: { openingHours: OpeningHourRow[] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!openingHours?.length) return null;
  const status = getOpenStatus(openingHours, now);
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground">
      <span className={cn('relative flex h-2 w-2', status.open ? 'text-emerald-400' : 'text-rose-400')}>
        <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-60', status.open ? 'bg-emerald-400' : 'bg-rose-400')} />
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', status.open ? 'bg-emerald-400' : 'bg-rose-400')} />
      </span>
      <span className="font-medium text-foreground/90">{status.label}</span>
      <span className="hidden sm:inline">· {status.detail}</span>
    </span>
  );
}

function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { data } = useSiteData();
  const businessName = getSettingString(data?.settings ?? {}, 'business_name', 'Node Gaming Hub');
  const phone = getSettingString(data?.settings ?? {}, 'phone');
  const status = data?.openingHours?.length ? getOpenStatus(data.openingHours) : null;

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.title = location.pathname === '/' ? businessName : `${businessName}`;
  }, [businessName, location.pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/85 backdrop-blur-md">
      <div className="container flex h-16 items-center justify-between gap-4">
        <Brand />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-white/[0.06] text-foreground' : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {status && (
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground xl:inline-flex" title={status.detail}>
              <span className={cn('h-2 w-2 rounded-full', status.open ? 'bg-emerald-400' : 'bg-rose-400')} />
              {status.open ? 'Open now' : status.detail}
            </span>
          )}
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link to="/booking">Book a slot</Link>
          </Button>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-foreground lg:hidden"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-white/[0.06] bg-background lg:hidden">
          <nav className="container flex flex-col gap-1 py-4" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-xl px-3 py-3 text-base font-medium transition-colors',
                    isActive ? 'bg-primary/15 text-violet-200' : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground',
                  )
                }
              >
                {link.label}
                <ChevronRight className="h-4 w-4 opacity-50" />
              </NavLink>
            ))}
            <div className="mt-3 flex flex-col gap-2">
              <Button asChild size="lg">
                <Link to="/booking">Book a slot</Link>
              </Button>
              {phone && (
                <Button asChild variant="outline" size="lg">
                  <a href={`tel:${phone.replace(/\s+/g, '')}`}>
                    <Phone className="h-4 w-4" /> Call {phone}
                  </a>
                </Button>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { data } = useSiteData();
  const settings = data?.settings ?? {};
  const content = data?.content ?? {};
  const footer = getFooter(content);
  const businessName = getSettingString(settings, 'business_name', 'Node Gaming Hub');
  const phone = getSettingString(settings, 'phone');
  const email = getSettingString(settings, 'email');
  const address = getSettingString(settings, 'address');
  const whatsapp = toWhatsAppNumber(getSettingString(settings, 'whatsapp_number'));
  const instagram = getSettingString(settings, 'instagram_url');
  const hours = openingHoursSummary(data?.openingHours ?? []);
  const year = new Date().getFullYear();

  return (
    <footer className="mt-10 border-t border-white/[0.06] bg-black/20">
      <div className="container grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Brand />
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">{footer.note}</p>
          <div className="flex items-center gap-2">
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noreferrer"
                aria-label="WhatsApp"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-muted-foreground transition-colors hover:border-emerald-400/40 hover:text-emerald-300"
              >
                <Phone className="h-4 w-4" />
              </a>
            )}
            {instagram && (
              <a
                href={instagram}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-muted-foreground transition-colors hover:border-pink-400/40 hover:text-pink-300"
              >
                <Instagram className="h-4 w-4" />
              </a>
            )}
            {email && (
              <a
                href={`mailto:${email}`}
                aria-label="Email"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-muted-foreground transition-colors hover:border-secondary/40 hover:text-secondary"
              >
                <Mail className="h-4 w-4" />
              </a>
            )}
            {!whatsapp && !instagram && !email && (
              <span className="text-xs text-muted-foreground/70">Social links coming soon</span>
            )}
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Explore</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              { to: '/zones', label: 'Gaming zones' },
              { to: '/booking', label: 'Book a slot' },
              { to: '/membership', label: 'Membership plans' },
              { to: '/events', label: 'Events & tournaments' },
              { to: '/gallery', label: 'Gallery' },
              { to: '/contact', label: 'Contact & location' },
            ].map((link) => (
              <li key={link.to}>
                <Link to={link.to} className="text-muted-foreground transition-colors hover:text-foreground">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Opening hours</h4>
          {hours.length ? (
            <ul className="mt-4 space-y-2.5 text-sm">
              {hours.map((row) => (
                <li key={row.label} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className="text-right font-medium text-foreground/90">{row.value}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" /> Hours are being updated.
            </p>
          )}
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Visit us</h4>
          <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
              <span>{address || 'Address is being updated. Check back soon.'}</span>
            </li>
            {phone && (
              <li className="flex gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                <a href={`tel:${phone.replace(/\s+/g, '')}`} className="hover:text-foreground">
                  {phone}
                </a>
              </li>
            )}
            {email && (
              <li className="flex gap-2.5">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                <a href={`mailto:${email}`} className="hover:text-foreground">
                  {email}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/[0.06]">
        <div className="container flex flex-col items-start justify-between gap-3 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>© {year} {businessName}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/privacy" className="hover:text-foreground">Privacy policy</Link>
            <Link to="/terms" className="hover:text-foreground">Booking terms</Link>
            <Link to="/admin/login" className="hover:text-foreground">Staff login</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({ children }: { children?: ReactNode }) {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <Navbar />
      <main id="main" className="flex-1">
        {children ?? <Outlet />}
      </main>
      <Footer />
    </div>
  );
}

export function PageHero({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden border-b border-white/[0.06]">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" aria-hidden="true" />
      <div className="container relative py-14 sm:py-20">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-foreground sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">{subtitle}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </section>
  );
}

export function DataErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="surface mx-auto flex max-w-xl flex-col items-center gap-3 p-8 text-center">
      <AlertTriangle className="h-8 w-8 text-amber-400" />
      <h2 className="text-lg font-semibold">We couldn&apos;t load this right now</h2>
      <p className="text-sm text-muted-foreground">{message || 'Please check your connection and try again.'}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="surface flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon && <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.04] text-muted-foreground">{icon}</div>}
      <h3 className="text-base font-semibold">{title}</h3>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}


