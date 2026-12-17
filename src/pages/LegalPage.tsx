import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { DataErrorState, PageHero } from '@/components/PublicLayout';
import { useSiteData } from '@/hooks/useSiteData';
import { getLegal } from '@/lib/content';

function renderBody(body: string) {
  const blocks = body.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block, index) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    const isList = lines.length > 1 && lines.every((line) => /^[-•*]\s+/.test(line));
    if (isList) {
      return (
        <ul key={index}>
          {lines.map((line, lineIndex) => (
            <li key={lineIndex}>{line.replace(/^[-•*]\s+/, '')}</li>
          ))}
        </ul>
      );
    }
    return <p key={index}>{block}</p>;
  });
}

export function LegalPage({ type }: { type: 'privacy_policy' | 'booking_terms' }) {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const title = type === 'privacy_policy' ? 'Privacy policy' : 'Booking terms';
  const legal = getLegal(data?.content ?? {}, type);

  return (
    <>
      <PageHero
        eyebrow="Legal"
        title={title}
        subtitle={type === 'privacy_policy' ? 'How we collect, use and protect your information.' : 'The terms that apply when you book a session with us.'}
      />
      <section className="section">
        <div className="container max-w-3xl">
          {isLoading && (
            <div className="space-y-4">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          )}
          {isError && <DataErrorState message={error instanceof Error ? error.message : undefined} onRetry={() => refetch()} />}
          {!isLoading && !isError && (
            <div className="surface prose-legal p-6 sm:p-8">
              {legal.updated_on && <p className="text-xs uppercase tracking-wider text-muted-foreground">Last updated: {legal.updated_on}</p>}
              {legal.sections.map((section, index) => (
                <section key={`${section.heading}-${index}`}>
                  {section.heading && <h3>{section.heading}</h3>}
                  <div>{renderBody(section.body)}</div>
                </section>
              ))}
              <div className="mt-8 border-t border-white/[0.06] pt-5 text-sm text-muted-foreground">
                Questions about this policy?{' '}
                <Link to="/contact" className="font-medium text-secondary hover:underline">
                  Contact the hub
                </Link>
                .
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
