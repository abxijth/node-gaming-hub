import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Clock, Instagram, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHero } from '@/components/PublicLayout';
import { Turnstile } from '@/components/Turnstile';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import { getSettingString } from '@/lib/content';
import { openingHoursSummary } from '@/lib/time';
import { contactSchema, type ContactFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/utils';
import { toWhatsAppNumber } from '@/lib/whatsapp';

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

  const mapEmbedUrl = mapUrl && (mapUrl.includes('/maps/embed') || mapUrl.includes('output=embed'))
    ? mapUrl
    : mapUrl
      ? `https://maps.google.com/maps?q=${encodeURIComponent(address || businessName)}&output=embed`
      : null;

  return (
    <>
      <PageHero
        eyebrow="Contact & location"
        title="Come say hello"
        subtitle="Questions about bookings, memberships, parties or tournaments? Send us a message, call the hub or drop by during opening hours."
      />

      <section className="section">
        <div className="container grid gap-8 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="space-y-5">
            <div className="surface p-6">
              <h2 className="font-display text-lg font-semibold">Visit {businessName}</h2>
              <ul className="mt-4 space-y-4 text-sm">
                <li className="flex gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
                  <div>
                    <p className="font-medium">Address</p>
                    <p className="mt-0.5 text-muted-foreground">{address || 'Address is being updated. Contact us for directions.'}</p>
                    {mapUrl && (
                      <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-medium text-secondary hover:underline">
                        Open in Google Maps
                      </a>
                    )}
                  </div>
                </li>
                <li className="flex gap-3">
                  <Phone className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
                  <div>
                    <p className="font-medium">Phone</p>
                    {phone ? (
                      <a href={`tel:${phone.replace(/\s+/g, '')}`} className="mt-0.5 block text-muted-foreground hover:text-foreground">
                        {phone}
                      </a>
                    ) : (
                      <p className="mt-0.5 text-muted-foreground">Phone number coming soon.</p>
                    )}
                  </div>
                </li>
                <li className="flex gap-3">
                  <Mail className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
                  <div>
                    <p className="font-medium">Email</p>
                    {email ? (
                      <a href={`mailto:${email}`} className="mt-0.5 block text-muted-foreground hover:text-foreground">
                        {email}
                      </a>
                    ) : (
                      <p className="mt-0.5 text-muted-foreground">Email coming soon.</p>
                    )}
                  </div>
                </li>
                {whatsapp && (
                  <li className="flex gap-3">
                    <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    <div>
                      <p className="font-medium">WhatsApp</p>
                      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="mt-0.5 block text-muted-foreground hover:text-foreground">
                        Chat with the hub
                      </a>
                    </div>
                  </li>
                )}
                {instagram && (
                  <li className="flex gap-3">
                    <Instagram className="mt-0.5 h-5 w-5 shrink-0 text-pink-400" />
                    <div>
                      <p className="font-medium">Instagram</p>
                      <a href={instagram} target="_blank" rel="noreferrer" className="mt-0.5 block break-all text-muted-foreground hover:text-foreground">
                        {instagram.replace(/^https?:\/\/(www\.)?instagram\.com\/?/, '@').replace(/\/$/, '')}
                      </a>
                    </div>
                  </li>
                )}
              </ul>
            </div>

            <div className="surface p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <Clock className="h-5 w-5 text-secondary" /> Opening hours
              </h2>
              {hourRows.length ? (
                <dl className="mt-4 space-y-2.5 text-sm">
                  {hourRows.map((row) => (
                    <div key={row.label} className="flex justify-between gap-4 border-b border-white/[0.06] pb-2.5 last:border-0 last:pb-0">
                      <dt className="text-muted-foreground">{row.label}</dt>
                      <dd className="font-medium">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Opening hours are being updated.</p>
              )}
              <p className="mt-4 text-xs text-muted-foreground">Holiday closures and maintenance windows are shown when booking online.</p>
            </div>

            {mapEmbedUrl && (
              <div className="overflow-hidden rounded-2xl border border-white/[0.07]">
                <iframe
                  title="Map to the hub"
                  src={mapEmbedUrl}
                  className="h-64 w-full"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Send us a message</CardTitle>
            </CardHeader>
            <CardContent>
              {submitted ? (
                <div className="flex flex-col items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5">
                  <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  <div>
                    <h3 className="font-semibold">Message sent</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Thanks for reaching out! Our team will get back to you as soon as possible.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                    Send another message
                  </Button>
                </div>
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
                    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                      {serverError}
                    </div>
                  )}
                  <Button type="submit" size="lg" disabled={isSubmitting || !token}>
                    <Send className="h-4 w-4" /> {isSubmitting ? 'Sending…' : 'Send message'}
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
