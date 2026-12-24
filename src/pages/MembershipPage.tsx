import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Clock, MessageCircle, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, EmptyState, PageHero } from '@/components/PublicLayout';
import { Turnstile } from '@/components/Turnstile';
import { useSiteData } from '@/hooks/useSiteData';
import { apiPost } from '@/lib/api';
import { getSettingString } from '@/lib/content';
import { enquirySchema, type EnquiryFormValues } from '@/lib/validation';
import { formatHoursFromMinutes, formatPaise, getErrorMessage } from '@/lib/utils';
import { toWhatsAppNumber } from '@/lib/whatsapp';

export function MembershipPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const [searchParams] = useSearchParams();
  const initialPlan = searchParams.get('plan') ?? '';
  const [token, setToken] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [planId, setPlanId] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EnquiryFormValues>({
    resolver: zodResolver(enquirySchema),
    defaultValues: { name: '', phone: '', plan_id: '', message: '' },
  });

  useEffect(() => {
    if (!data || !initialPlan) return;
    const match = data.plans.find((plan) => plan.slug === initialPlan);
    if (match) {
      setPlanId(match.id);
      setValue('plan_id', match.id);
      setValue('message', `I'm interested in the ${match.name} membership.`);
    }
  }, [data, initialPlan, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await apiPost('/api/memberships/enquiry', {
        name: values.name,
        phone: values.phone,
        plan_id: values.plan_id || '',
        message: values.message ?? '',
        turnstile_token: token ?? '',
      });
      setSubmitted(true);
      setPlanId('');
      reset();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  });

  const whatsapp = toWhatsAppNumber(getSettingString(data?.settings ?? {}, 'whatsapp_number'));

  return (
    <>
      <PageHero
        title="Memberships"
        subtitle="Prepay for gaming time and use your membership code when you book."
      />

      <section className="section" id="plans">
        <div className="container">
          {isLoading && (
            <div className="grid gap-5 md:grid-cols-3">
              <Skeleton className="h-96" />
              <Skeleton className="h-96" />
              <Skeleton className="h-96" />
            </div>
          )}
          {isError && <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />}
          {!isLoading && !isError && data && data.plans.length === 0 && (
            <EmptyState icon={<Sparkles className="h-6 w-6" />} title="Plans are being updated" description="Ask at the desk or get in touch for current membership options." />
          )}
          {!isLoading && !isError && data && data.plans.length > 0 && (
            <div className="grid gap-5 md:grid-cols-3">
              {data.plans.map((plan) => (
                <Card
                  key={plan.id}
                  id={plan.slug}
                  className={`flex flex-col ${plan.is_popular ? 'border-primary/50' : ''}`}
                >
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-3xl font-bold">{plan.name}</h2>
                      {plan.is_popular && <Badge variant="secondary">Popular plan</Badge>}
                    </div>
                    {plan.description && <p className="text-sm text-muted-foreground">{plan.description}</p>}
                  </CardHeader>
                  <CardContent className="flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-4xl font-bold">{formatPaise(plan.price_paise)}</span>
                    <span className="text-sm text-muted-foreground">/ {plan.validity_days} days</span>
                  </div>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                    <Clock className="h-4 w-4" /> {formatHoursFromMinutes(plan.minutes)} of gaming
                  </p>
                  <ul className="mt-5 flex-1 space-y-2.5 text-sm text-muted-foreground">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" /> {feature}
                      </li>
                    ))}
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" /> Valid for {plan.validity_days} days from activation
                    </li>
                  </ul>
                  </CardContent>
                  <CardFooter>
                  <Button
                    type="button"
                    className="w-full"
                    variant={plan.is_popular ? 'default' : 'outline'}
                    onClick={() => {
                      setPlanId(plan.id);
                      setValue('plan_id', plan.id);
                      setValue('message', `I'm interested in the ${plan.name} membership.`);
                      document.getElementById('enquiry')?.focus();
                    }}
                  >
                    Enquire about {plan.name}
                  </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section scroll-mt-16 border-t" id="enquiry" tabIndex={-1}>
        <div className="container grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h2 className="text-4xl font-bold">Ask about a plan</h2>
            <p className="mt-3 max-w-md text-muted-foreground">
              Send an enquiry and we’ll help you choose a plan. Staff activate your membership and give you a code to use when booking.
            </p>
            {whatsapp && (
              <Button asChild variant="outline" className="mt-5">
                <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent('Hi! I would like to know more about Node Gaming Hub memberships.')}`} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4" /> Chat on WhatsApp
                </a>
              </Button>
            )}
            <div className="mt-6 text-sm text-muted-foreground">
              Already a member?{' '}
              <Link to="/booking" className="font-medium text-primary hover:underline">
                Use your member code when booking a slot
              </Link>
              .
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Membership enquiry</CardTitle>
            </CardHeader>
            <CardContent>
              {submitted ? (
                <div className="flex flex-col items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5">
                  <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  <div>
                    <h3 className="font-semibold">Enquiry received</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Thanks! Our team will contact you on your mobile number to activate your membership.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                    Send another enquiry
                  </Button>
                </div>
              ) : (
                <form onSubmit={onSubmit} className="space-y-4" noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="enq-name">Your name</Label>
                      <Input id="enq-name" autoComplete="name" {...register('name')} aria-invalid={Boolean(errors.name)} />
                      {errors.name && <p className="text-xs text-rose-300">{errors.name.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="enq-phone">Mobile number</Label>
                      <Input id="enq-phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile" {...register('phone')} aria-invalid={Boolean(errors.phone)} />
                      {errors.phone && <p className="text-xs text-rose-300">{errors.phone.message}</p>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="enq-plan">Plan of interest</Label>
                    <Select
                      value={planId}
                      onValueChange={(value) => {
                        setPlanId(value);
                        setValue('plan_id', value);
                      }}
                    >
                      <SelectTrigger id="enq-plan">
                        <SelectValue placeholder="Select a plan (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        {(data?.plans ?? []).map((plan) => (
                          <SelectItem key={plan.id} value={plan.id}>
                            {plan.name} — {formatPaise(plan.price_paise)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="enq-message">Message (optional)</Label>
                    <Textarea id="enq-message" rows={3} placeholder="Anything you'd like us to know?" {...register('message')} />
                    {errors.message && <p className="text-xs text-rose-300">{errors.message.message}</p>}
                  </div>
                  <Turnstile onToken={setToken} />
                  {serverError && (
                    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                      {serverError}
                    </div>
                  )}
                  <Button type="submit" size="lg" disabled={isSubmitting || !token} className="w-full sm:w-auto">
                    <Send className="h-4 w-4" /> {isSubmitting ? 'Sending…' : 'Send enquiry'}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    By sending an enquiry you agree to our{' '}
                    <Link to="/privacy" className="underline hover:text-foreground">privacy policy</Link>.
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
