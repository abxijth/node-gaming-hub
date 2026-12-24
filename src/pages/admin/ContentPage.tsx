import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError } from '@/lib/admin';
import { getFaq, getLegal } from '@/lib/content';
import { supabase } from '@/lib/supabase';
import type { ContentMap } from '@/lib/types';

const SECTIONS = [
  { key: 'faq', title: 'FAQ' },
  { key: 'privacy_policy', title: 'Privacy policy' },
  { key: 'booking_terms', title: 'Booking terms' },
] as const;

type ContentKey = (typeof SECTIONS)[number]['key'];

function ContentEditor({ content, contentKey, title }: { content: ContentMap; contentKey: ContentKey; title: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isFaq = contentKey === 'faq';
  const headingLabel = isFaq ? 'Question' : 'Section heading';
  const bodyLabel = isFaq ? 'Answer' : 'Section text';
  const [rows, setRows] = useState(() => contentKey === 'faq'
    ? getFaq(content).map(({ question, answer }) => ({ heading: question, body: answer }))
    : getLegal(content, contentKey).sections);
  const [updatedOn, setUpdatedOn] = useState(() => contentKey === 'faq' ? '' : getLegal(content, contentKey).updated_on);
  const save = useMutation({
    mutationFn: async () => {
      const sections = rows.filter(({ heading, body }) => isFaq
        ? heading.trim() && body.trim()
        : heading.trim() || body.trim());
      if (!sections.length) throw new Error(isFaq ? 'Add a question and answer.' : 'Add at least one section.');
      const value = isFaq
        ? sections.map(({ heading, body }) => ({ question: heading, answer: body }))
        : { updated_on: updatedOn, sections };
      const { error } = await supabase.from('site_content').upsert({
        key: contentKey,
        value,
        updated_at: new Date().toISOString(),
        updated_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['site-data'] });
      toast.success('Changes published.');
    },
  });

  function updateRow(index: number, field: 'heading' | 'body', value: string) {
    setRows((current) => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  }

  return (
    <Card>
      <CardHeader><h2 className="text-3xl font-semibold">{title}</h2></CardHeader>
      <CardContent className="grid gap-4">
        {!isFaq && (
          <div className="grid max-w-xs gap-2">
            <Label htmlFor={`updated-${contentKey}`}>Last updated</Label>
            <Input id={`updated-${contentKey}`} type="date" value={updatedOn} onChange={(event) => setUpdatedOn(event.target.value)} />
          </div>
        )}
        {rows.map((row, index) => (
          <fieldset key={index} className="grid gap-2 rounded-lg border p-4">
            <legend className="px-1 text-xs text-muted-foreground">{isFaq ? 'Question' : 'Section'} {index + 1}</legend>
            <div className="flex items-center gap-2">
              <Input aria-label={`${headingLabel} ${index + 1}`} placeholder={headingLabel} value={row.heading} onChange={(event) => updateRow(index, 'heading', event.target.value)} />
              <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${isFaq ? 'question' : 'section'} ${index + 1}`} onClick={() => setRows((current) => current.filter((_, i) => i !== index))}>
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            <Textarea aria-label={`${bodyLabel} ${index + 1}`} placeholder={bodyLabel} value={row.body} onChange={(event) => updateRow(index, 'body', event.target.value)} />
          </fieldset>
        ))}
        {save.isError && <ErrorBlock message={friendlyError(save.error)} />}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setRows((current) => [...current, { heading: '', body: '' }])}>
          <Plus aria-hidden="true" /> Add {isFaq ? 'question' : 'section'}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Publishing…' : 'Publish changes'}</Button>
      </CardFooter>
    </Card>
  );
}

export function ContentPage() {
  const { data, isPending, isError, error, refetch } = useSiteData();

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Website content" description="Edit the frequently asked questions, privacy policy, and booking terms." />
      {isPending && <LoadingBlock label="Loading website content…" />}
      {isError && <ErrorBlock message={friendlyError(error)} onRetry={() => void refetch()} />}
      {data && (
        <Tabs defaultValue="faq">
          <TabsList className="h-auto flex-wrap justify-start">
            {SECTIONS.map(({ key, title }) => <TabsTrigger key={key} value={key}>{title}</TabsTrigger>)}
          </TabsList>
          {SECTIONS.map(({ key, title }) => (
            <TabsContent key={key} value={key}>
              <ContentEditor contentKey={key} title={title} content={data.content} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}
