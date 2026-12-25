import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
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
import { getErrorMessage } from '@/lib/utils';
import { venuePhotos } from '@/lib/venueMedia';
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
            {(phone || email || whatsapp || instagram) && (
              <Card>
                <CardHeader><h2 className="text-3xl font-bold">Call or message</h2></CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {phone && <Button asChild variant="outline" size="sm"><a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a></Button>}
                  {email && <Button asChild variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal break-all"><a href={`mailto:${email}`}>{email}</a></Button>}
                  {whatsapp && <Button asChild variant="outline" size="sm"><a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">WhatsApp</a></Button>}
                  {instagram && <Button asChild variant="outline" size="sm"><a href={instagram} target="_blank" rel="noreferrer">Instagram</a></Button>}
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
