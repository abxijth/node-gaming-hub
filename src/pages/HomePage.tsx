import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Gamepad2, Timer } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState } from '@/components/PublicLayout';
import { VenuePhoto } from '@/components/VenueMedia';
import { useSiteData } from '@/hooks/useSiteData';
import { getFaq } from '@/lib/content';
import { venuePhotos } from '@/lib/venueMedia';

export function HomePage() {
  const { data, isPending, isError, error, refetch } = useSiteData();
  const faq = getFaq(data?.content ?? {});

  return (
    <>
      <section className="border-b bg-card">
        <div className="container grid gap-10 py-14 sm:py-20 lg:grid-cols-[1.2fr_0.8fr] lg:items-end lg:gap-16 lg:py-24">
          <div>
            <p className="eyebrow">Node Gaming Hub</p>
            <h1 className="mt-3 text-[clamp(3.4rem,8vw,7.5rem)] font-bold uppercase leading-[0.91]">
              PlayStation <span className="block text-primary">&amp; sim racing</span>
            </h1>
            <p className="mt-5 max-w-sm text-pretty leading-relaxed text-muted-foreground">
              A gaming lounge with three PlayStation setups and one sim racing rig. Book a session for yourself or come with friends.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" className="px-4 sm:px-8">
                <Link to="/booking">Book a slot <ArrowUpRight aria-hidden="true" /></Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="px-4 sm:px-8">
                <Link to="/zones">View setups</Link>
              </Button>
            </div>
          </div>
          <Card className="border-primary/30 bg-background">
            <CardContent className="divide-y p-0">
              <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 p-4 sm:gap-5 sm:p-6">
                <span className="grid size-12 place-items-center rounded-md bg-accent text-primary"><Gamepad2 aria-hidden="true" /></span>
                <p className="text-base font-semibold">PlayStation</p>
                <p className="font-display text-5xl font-bold tabular-nums text-primary">03</p>
              </div>
              <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 p-4 sm:gap-5 sm:p-6">
                <span className="grid size-12 place-items-center rounded-md bg-accent text-primary"><Timer aria-hidden="true" /></span>
                <p className="text-base font-semibold">Sim racing</p>
                <p className="font-display text-5xl font-bold tabular-nums text-primary">01</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="inside-the-hub" className="border-b">
        <div className="container py-12 sm:py-16">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">The venue</p>
              <h2 id="inside-the-hub" className="mt-2 text-4xl font-bold uppercase sm:text-5xl">Inside Node Gaming Hub</h2>
              <p className="mt-2 text-sm text-muted-foreground">Get a feel for the lounge before you book.</p>
            </div>
            <Button asChild><Link to="/booking">Book a session <ArrowUpRight aria-hidden="true" /></Link></Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr] lg:grid-rows-2">
            <VenuePhoto scene="room" title="A wide look at the lounge" src={venuePhotos.lounge}
              className="aspect-[3/2] sm:col-span-2 sm:aspect-[2/1] lg:col-span-1 lg:row-span-2 lg:aspect-auto" />
            <VenuePhoto scene="playstation" title="PlayStation area" src={venuePhotos.playstation} className="aspect-video lg:aspect-[2.3/1]" />
            <VenuePhoto scene="racing" title="Sim racing rig" src={venuePhotos.racing} className="aspect-video lg:aspect-[2.3/1]" />
          </div>
        </div>
      </section>

      <section className="container grid gap-8 py-12 sm:py-16 lg:grid-cols-[1fr_1.35fr] lg:gap-16">
        <div>
          <h2 className="text-4xl font-bold uppercase sm:text-5xl">Before you visit</h2>
          <p className="mt-3 max-w-sm leading-relaxed text-muted-foreground">
            Find our opening hours, address, and directions on the contact page.
          </p>
          <Button asChild variant="link" className="mt-2 px-0">
            <Link to="/contact">Contact and directions <ArrowRight aria-hidden="true" /></Link>
          </Button>
        </div>
        {isPending ? (
          <Skeleton className="h-36" />
        ) : isError ? (
          <DataErrorState message={error.message} onRetry={() => void refetch()} />
        ) : (
          <Accordion type="single" collapsible>
            {faq.map(({ question, answer }) => (
              <AccordionItem key={question} value={question}>
                <AccordionTrigger className="text-left">{question}</AccordionTrigger>
                <AccordionContent className="whitespace-pre-line text-muted-foreground">{answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </section>
    </>
  );
}
