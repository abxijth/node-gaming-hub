import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowUpRight, CheckCircle2, Instagram, Mail, MessageCircle, Phone, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PageHero } from '@/components/PublicLayout';
import { Turnstile } from '@/components/Turnstile';
import { VenuePhoto } from '@/components/VenueMedia';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import { getSettingString } from '@/lib/content';
import { openingHoursSummary } from '@/lib/time';
import { contactSchema, type ContactFormValues } from '@/lib/validation';
import { cn, getErrorMessage } from '@/lib/utils';
import { venuePhotos } from '@/lib/venueMedia';
import { toWhatsAppNumber } from '@/lib/whatsapp';

function BreakableEmail({ email }: { email: string }) {
  const parts = email.match(/[^@.]+[@.]?/g) ?? [email];
  return <>{parts.map((part, index) => <span key={`${part}-${index}`}>{index > 0 && <wbr />}{part}</span>)}</>;
}

export function ContactPage() {
  const { data } = useSiteData();
  const settings = data?.settings ?? {};
  const businessName = getSettingString(settings, 'business_name', 'Node Gaming Hub');
  const phone = getSettingString(settings, 'phone');
  const whatsapp = toWhatsAppNumber(getSettingString(settings, 'whatsapp_number'));
  const email = getSettingString(settings, 'email');
  const address = getSettingString(settings, 'address');
  const mapUrl = getSettingString(settings, 'map_url');
  const instagram = getSettingString(settings, 'instagram_url');
  const hourRows = openingHoursSummary(data?.openingHours ?? []);

  const [token, setToken] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  type ContactLink = {
    label: string;
    value: string;
    href: string;
    icon: LucideIcon;
    iconClass: string;
    hoverClass: string;
    valueClass?: string;
    external?: boolean;
  };

  const contactLinks: ContactLink[] = [
    ...(phone ? [{
      label: 'Call us',
      value: phone,
      href: `tel:${phone.replace(/\s+/g, '')}`,
      icon: Phone,
      iconClass: 'from-sky-400 to-blue-500 shadow-sky-500/25',
      hoverClass: 'hover:border-sky-400/40 hover:bg-sky-400/[0.06]',
    }] : []),
    ...(whatsapp ? [{
      label: 'WhatsApp',
      value: 'Chat with us',
      href: `https://wa.me/${whatsapp}`,
      icon: MessageCircle,
      iconClass: 'from-emerald-400 to-green-500 shadow-emerald-500/25',
      hoverClass: 'hover:border-emerald-400/40 hover:bg-emerald-400/[0.06]',
      external: true,
    }] : []),
    ...(email ? [{
      label: 'Email us',
      value: email,
      href: `mailto:${email}`,
      icon: Mail,
      iconClass: 'from-amber-400 to-orange-500 shadow-amber-500/25',
      hoverClass: 'hover:border-amber-400/40 hover:bg-amber-400/[0.06]',
      valueClass: 'text-[12px] leading-5',
    }] : []),
    ...(instagram ? [{
      label: 'Instagram',
      value: 'Follow us',
      href: instagram,
      icon: Instagram,
      iconClass: 'from-fuchsia-500 via-pink-500 to-orange-400 shadow-pink-500/25',
      hoverClass: 'hover:border-pink-400/40 hover:bg-pink-400/[0.06]',
      external: true,
    }] : []),
  ];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: '', phone: '', email: '', subject: '', message: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await apiPost('/api/contact', {
        name: values.name,
        phone: values.phone ?? '',
        email: values.email ?? '',
        subject: values.subject ?? '',
        message: values.message,
        turnstile_token: token ?? '',
      });
      setSubmitted(true);
      reset();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  });

  const directions = mapUrl || (address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
    : '');

  return (
    <>
      <PageHero title="Contact" subtitle="Find the lounge, check our hours, or ask us about a booking." />

      <section className="section">
        <div className="container grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <Card>
              <CardHeader><h2 className="text-3xl font-bold">Visit {businessName}</h2></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <address className="not-italic text-muted-foreground">{address || 'Use the contact form to ask for directions.'}</address>
                {directions && <Button size="sm" variant="outline" asChild>
                  <a href={directions} target="_blank" rel="noreferrer">Get directions <ArrowUpRight aria-hidden="true" /></a>
                </Button>}
                <VenuePhoto scene="entrance" title="What to look for when you arrive" src={venuePhotos.entrance} />
                {hourRows.length > 0 && <h3 className="pt-3 font-semibold">Opening hours</h3>}
                <dl className="divide-y">
                  {hourRows.map(({ label, value }) => (
                    <div key={label} className="flex justify-between gap-4 py-2.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-right font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
            {contactLinks.length > 0 && (
              <Card>
                <CardHeader><h2 className="text-3xl font-bold">Call or message</h2></CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    {contactLinks.map((link, index) => {
                      const Icon = link.icon;
                      const isLastOdd = contactLinks.length % 2 === 1 && index === contactLinks.length - 1;
                      return (
                        <a
                          key={link.label}
                          href={link.href}
                          {...(link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                          className={cn(
                            'group relative flex min-w-0 items-center gap-3 rounded-lg border bg-background/40 p-3 transition-colors',
                            link.hoverClass,
                            isLastOdd && 'col-span-full',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              'grid size-10 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white shadow-sm transition-transform group-hover:scale-105',
                              link.iconClass,
                            )}
                          >
                            <Icon className="size-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{link.label}</span>
                            <span className={cn('mt-0.5 block break-words text-sm font-semibold leading-snug text-foreground', link.valueClass)}>
                              {link.label === 'Email us' ? <BreakableEmail email={link.value} /> : link.value}
                            </span>
                          </span>
                          <ArrowUpRight
                            aria-hidden="true"
                            className="absolute right-3 top-3 size-4 text-muted-foreground transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                          />
                        </a>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <Card className="self-start">
            <CardHeader>
              <CardTitle className="font-display text-3xl">Send a message</CardTitle>
            </CardHeader>
            <CardContent>
              {submitted ? (
                <Alert>
                  <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  <div>
                    <h3 className="mb-1 font-medium">Message sent</h3>
                    <AlertDescription>We’ll reply using the contact details you provided.</AlertDescription>
                  </div>
                  <Button className="mt-3" variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                    Send another message
                  </Button>
                </Alert>
              ) : (
                <form onSubmit={onSubmit} className="space-y-4" noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="ct-name">Your name</Label>
                      <Input id="ct-name" autoComplete="name" {...register('name')} aria-invalid={Boolean(errors.name)} />
                      {errors.name && <p className="text-xs text-rose-300">{errors.name.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ct-phone">Mobile number</Label>
                      <Input id="ct-phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile" {...register('phone')} aria-invalid={Boolean(errors.phone)} />
                      {errors.phone && <p className="text-xs text-rose-300">{errors.phone.message}</p>}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="ct-email">Email (optional)</Label>
                      <Input id="ct-email" type="email" autoComplete="email" {...register('email')} aria-invalid={Boolean(errors.email)} />
                      {errors.email && <p className="text-xs text-rose-300">{errors.email.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ct-subject">Subject (optional)</Label>
                      <Input id="ct-subject" placeholder="Booking, party, feedback…" {...register('subject')} />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ct-message">Message</Label>
                    <Textarea id="ct-message" rows={5} placeholder="How can we help?" {...register('message')} aria-invalid={Boolean(errors.message)} />
                    {errors.message && <p className="text-xs text-rose-300">{errors.message.message}</p>}
                  </div>
                  <Turnstile onToken={setToken} />
                  {serverError && (
                    <Alert variant="destructive"><AlertDescription>{serverError}</AlertDescription></Alert>
                  )}
                  <Button type="submit" size="lg" disabled={isSubmitting || !token}>
                    {isSubmitting ? 'Sending…' : 'Send message'}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Please add either a mobile number or email so we can reply. We use your details only to respond to your enquiry.
                  </p>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </section>
    </>
  );
}
