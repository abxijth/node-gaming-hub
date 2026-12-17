import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Clock, HelpCircle, MessageCircle, Send, Sparkles, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
        eyebrow="Membership"
        title="Level up your hours"
        subtitle="Prepaid gaming hours that work across every zone. Pick a plan, visit when you like, and use your member code when booking online or at the desk."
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
                <div
                  key={plan.id}
                  id={plan.slug}
                  className={`relative flex flex-col rounded-2xl border bg-card/80 p-6 sm:p-7 ${
                    plan.is_popular ? 'border-primary/50 shadow-[0_0_45px_-20px_hsl(258_90%_60%/0.8)]' : 'border-white/[0.07]'
                  }`}
                >
                  {plan.is_popular && (
                    <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-white">
                      <Sparkles className="h-3 w-3" /> Best value
                    </span>
                  )}
                  <h2 className="font-display text-xl font-bold">{plan.name}</h2>
                  {plan.description && <p className="mt-1.5 text-sm text-muted-foreground">{plan.description}</p>}
                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="font-display text-4xl font-bold">{formatPaise(plan.price_paise)}</span>
                    <span className="text-sm text-muted-foreground">/ {plan.validity_days} days</span>
                  </div>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-secondary">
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
                  <Button
                    type="button"
                    className="mt-6"
                    variant={plan.is_popular ? 'default' : 'outline'}
                    onClick={() => {
                      setPlanId(plan.id);
                      setValue('plan_id', plan.id);
                      setValue('message', `I'm interested in the ${plan.name} membership.`);
                      document.getElementById('enquiry')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Enquire about {plan.name}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section border-y border-white/[0.06] bg-black/20">
        <div className="container grid gap-6 lg:grid-cols-3">
          <div className="surface p-6">
            <Users className="h-5 w-5 text-violet-300" />
            <h3 className="mt-4 font-display text-lg font-semibold">One plan, every zone</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Use your prepaid hours in the PC Arena, Console Lounge or VR Zone. Hours are tracked in minutes and deducted once per session based on the session length you book.
            </p>
          </div>
          <div className="surface p-6">
            <Clock className="h-5 w-5 text-cyan-300" />
            <h3 className="mt-4 font-display text-lg font-semibold">Simple 30-day validity</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Your hours are valid for the plan period from activation. Renew before or after expiry to add fresh hours and extend your validity from the later date.
            </p>
          </div>
          <div className="surface p-6">
            <HelpCircle className="h-5 w-5 text-pink-300" />
            <h3 className="mt-4 font-display text-lg font-semibold">Activated at the desk</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Send an enquiry or visit the hub. Our team activates your membership, records your payment and shares your unique member code for online bookings.
            </p>
          </div>
        </div>
      </section>

      <section className="section" id="enquiry">
        <div className="container grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="eyebrow">Get started</p>
            <h2 className="mt-3 font-display text-3xl font-bold">Interested in a membership?</h2>
            <p className="mt-3 max-w-md text-muted-foreground">
              Share your details and our team will get in touch to activate your plan. No online payment is needed — memberships are confirmed at the venue or via UPI.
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
              <Link to="/booking" className="font-medium text-secondary hover:underline">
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
