import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, ErrorBlock, LoadingBlock, splitList } from '@/components/admin/ui';
import { useAuth } from '@/hooks/useAuth';
import { useSiteData } from '@/hooks/useSiteData';
import { friendlyError } from '@/lib/admin';
import {
  getFaq,
  getFooter,
  getHero,
  getHomeContent,
  getLegal,
  type FaqItem,
  type HeroContent,
  type HomeContent,
  type HowStep,
  type LegalContent,
} from '@/lib/content';
import { supabase } from '@/lib/supabase';
import type { ContentMap } from '@/lib/types';
import { toast } from 'sonner';

function useContentSaver() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const saveContent = async (key: string, value: unknown) => {
    const { error } = await supabase.from('site_content').upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
      updated_by: user?.id ?? null,
    });
    if (error) throw new Error(friendlyError(error));
    await queryClient.invalidateQueries({ queryKey: ['site-data'] });
    toast.success('Content saved. The website updates immediately.');
  };

  return saveContent;
}

function SaveButton({ saving, onClick }: { saving: boolean; onClick: () => void }) {
  return (
    <Button type="button" size="sm" onClick={onClick} disabled={saving}>
      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
      {saving ? 'Saving…' : 'Save changes'}
    </Button>
  );
}

function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
      {error}
    </div>
  );
}

function HeroEditor({ content }: { content: ContentMap }) {
  const saveContent = useContentSaver();
  const initial = getHero(content);
  const [form, setForm] = useState<HeroContent>(initial);
  const [highlights, setHighlights] = useState(initial.highlights.join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof HeroContent, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveContent('hero', { ...form, highlights: splitList(highlights) });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="surface space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Homepage hero</h2>
          <p className="text-xs text-muted-foreground">The first section visitors see at the top of the homepage.</p>
        </div>
        <SaveButton saving={saving} onClick={() => void save()} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="hero-eyebrow">Eyebrow text</Label>
          <Input id="hero-eyebrow" value={form.eyebrow} onChange={(e) => update('eyebrow', e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hero-highlights">Highlights (comma separated)</Label>
          <Input id="hero-highlights" value={highlights} onChange={(e) => setHighlights(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hero-l1">Title — first line</Label>
          <Input id="hero-l1" value={form.title_line1} onChange={(e) => update('title_line1', e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hero-l2">Title — highlighted line</Label>
          <Input id="hero-l2" value={form.title_line2} onChange={(e) => update('title_line2', e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="hero-subtitle">Subtitle</Label>
          <Textarea id="hero-subtitle" rows={3} value={form.subtitle} onChange={(e) => update('subtitle', e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hero-primary">Primary button label</Label>
          <Input id="hero-primary" value={form.primary_cta} onChange={(e) => update('primary_cta', e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="hero-secondary">Secondary button label</Label>
          <Input id="hero-secondary" value={form.secondary_cta} onChange={(e) => update('secondary_cta', e.target.value)} />
        </div>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function HomeEditor({ content }: { content: ContentMap }) {
  const saveContent = useContentSaver();
  const initial = getHomeContent(content);
  const [form, setForm] = useState<HomeContent>(initial);
  const [steps, setSteps] = useState<HowStep[]>(initial.how_steps);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof HomeContent, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const updateStep = (index: number, key: keyof HowStep, value: string) => {
    setSteps((current) => current.map((step, i) => (i === index ? { ...step, [key]: value } : step)));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveContent('home', {
        ...form,
        how_steps: steps.filter((step) => step.title.trim() && step.body.trim()),
      });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const textFields: { key: keyof HomeContent; label: string }[] = [
    { key: 'zones_eyebrow', label: 'Zones eyebrow' },
    { key: 'zones_title', label: 'Zones title' },
    { key: 'zones_subtitle', label: 'Zones subtitle' },
    { key: 'how_eyebrow', label: 'How it works eyebrow' },
    { key: 'how_title', label: 'How it works title' },
    { key: 'membership_eyebrow', label: 'Membership eyebrow' },
    { key: 'membership_title', label: 'Membership title' },
    { key: 'membership_subtitle', label: 'Membership subtitle' },
    { key: 'events_eyebrow', label: 'Events eyebrow' },
    { key: 'events_title', label: 'Events title' },
    { key: 'events_subtitle', label: 'Events subtitle' },
    { key: 'faq_eyebrow', label: 'FAQ eyebrow' },
    { key: 'faq_title', label: 'FAQ title' },
    { key: 'cta_title', label: 'Closing CTA title' },
    { key: 'cta_subtitle', label: 'Closing CTA subtitle' },
  ];

  return (
    <div className="space-y-4">
      <div className="surface space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Homepage sections</h2>
            <p className="text-xs text-muted-foreground">Headings and descriptions for each section of the homepage.</p>
          </div>
          <SaveButton saving={saving} onClick={() => void save()} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {textFields.map((field) => (
            <div key={field.key} className={`space-y-2 ${field.key.endsWith('_subtitle') || field.key === 'zones_subtitle' ? 'sm:col-span-2' : ''}`}>
              <Label htmlFor={`home-${field.key}`}>{field.label}</Label>
              {field.key.endsWith('_subtitle') ? (
                <Textarea
                  id={`home-${field.key}`}
                  rows={2}
                  value={String(form[field.key] ?? '')}
                  onChange={(e) => update(field.key, e.target.value)}
                />
              ) : (
                <Input
                  id={`home-${field.key}`}
                  value={String(form[field.key] ?? '')}
                  onChange={(e) => update(field.key, e.target.value)}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="surface space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">“How it works” steps</h2>
            <p className="text-xs text-muted-foreground">Shown as a three-step guide on the homepage. You can have any number of steps.</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSteps((current) => [...current, { title: '', body: '' }])}
          >
            <Plus className="h-4 w-4" /> Add step
          </Button>
        </div>
        <div className="space-y-3">
          {steps.map((step, index) => (
            <div key={index} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-violet-200">
                  {index + 1}
                </span>
                <Input
                  aria-label={`Step ${index + 1} title`}
                  placeholder="Step title"
                  value={step.title}
                  onChange={(e) => updateStep(index, 'title', e.target.value)}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="shrink-0 text-rose-300"
                  onClick={() => setSteps((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Remove step ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <Textarea
                className="mt-2"
                rows={2}
                aria-label={`Step ${index + 1} description`}
                placeholder="Description"
                value={step.body}
                onChange={(e) => updateStep(index, 'body', e.target.value)}
              />
            </div>
          ))}
        </div>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function FaqEditor({ content }: { content: ContentMap }) {
  const saveContent = useContentSaver();
  const [items, setItems] = useState<FaqItem[]>(() => getFaq(content));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateItem = (index: number, key: keyof FaqItem, value: string) => {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const cleaned = items.filter((item) => item.question.trim() && item.answer.trim());
      if (!cleaned.length) throw new Error('Add at least one question and answer.');
      await saveContent('faq', cleaned);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="surface space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Frequently asked questions</h2>
          <p className="text-xs text-muted-foreground">Shown on the homepage and used to answer common customer questions.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setItems((current) => [...current, { question: '', answer: '' }])}>
            <Plus className="h-4 w-4" /> Add question
          </Button>
          <SaveButton saving={saving} onClick={() => void save()} />
        </div>
      </div>
      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Question ${index + 1}`}
                placeholder="Question"
                value={item.question}
                onChange={(e) => updateItem(index, 'question', e.target.value)}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="shrink-0 text-rose-300"
                onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                aria-label={`Remove question ${index + 1}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea
              className="mt-2"
              rows={2}
              aria-label={`Answer ${index + 1}`}
              placeholder="Answer"
              value={item.answer}
              onChange={(e) => updateItem(index, 'answer', e.target.value)}
            />
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function LegalEditor({
  contentKey,
  title,
  description,
  content,
}: {
  contentKey: 'privacy_policy' | 'booking_terms';
  title: string;
  description: string;
  content: ContentMap;
}) {
  const saveContent = useContentSaver();
  const [form, setForm] = useState<LegalContent>(() => getLegal(content, contentKey));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateSection = (index: number, key: 'heading' | 'body', value: string) => {
    setForm((current) => ({
      ...current,
      sections: current.sections.map((section, i) => (i === index ? { ...section, [key]: value } : section)),
    }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const sections = form.sections.filter((section) => section.heading.trim() || section.body.trim());
      if (!sections.length) throw new Error('Add at least one section.');
      await saveContent(contentKey, { updated_on: form.updated_on, sections });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="surface space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setForm((current) => ({
                ...current,
                sections: [...current.sections, { heading: '', body: '' }],
              }))
            }
          >
            <Plus className="h-4 w-4" /> Add section
          </Button>
          <SaveButton saving={saving} onClick={() => void save()} />
        </div>
      </div>
      <div className="space-y-2 sm:max-w-xs">
        <Label htmlFor={`legal-updated-${contentKey}`}>Last updated (shown on the page)</Label>
        <Input
          id={`legal-updated-${contentKey}`}
          type="date"
          value={form.updated_on}
          onChange={(e) => setForm((current) => ({ ...current, updated_on: e.target.value }))}
        />
      </div>
      <div className="space-y-3">
        {form.sections.map((section, index) => (
          <div key={index} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Section ${index + 1} heading`}
                placeholder="Section heading"
                value={section.heading}
                onChange={(e) => updateSection(index, 'heading', e.target.value)}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="shrink-0 text-rose-300"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    sections: current.sections.filter((_, i) => i !== index),
                  }))
                }
                aria-label={`Remove section ${index + 1}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea
              className="mt-2"
              rows={4}
              aria-label={`Section ${index + 1} body`}
              placeholder="Section text"
              value={section.body}
              onChange={(e) => updateSection(index, 'body', e.target.value)}
            />
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function FooterEditor({ content }: { content: ContentMap }) {
  const saveContent = useContentSaver();
  const initial = getFooter(content);
  const [note, setNote] = useState(initial.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveContent('footer', { note });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="surface max-w-2xl space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Footer</h2>
          <p className="text-xs text-muted-foreground">Short description shown in the website footer.</p>
        </div>
        <SaveButton saving={saving} onClick={() => void save()} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="footer-note">Footer note</Label>
        <Textarea id="footer-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

export function ContentPage() {
  const { data, isLoading, isError, error, refetch } = useSiteData();
  const [tab, setTab] = useState('hero');
  const content = data?.content ?? {};

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Website content"
        description="Edit the text and legal pages shown on the public website. Changes publish immediately once saved."
        actions={
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isLoading}>
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      {isLoading && <LoadingBlock label="Loading website content…" />}
      {isError && <ErrorBlock message={friendlyError(error)} onRetry={() => void refetch()} />}

      {data && (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="hero">Hero</TabsTrigger>
            <TabsTrigger value="home">Homepage</TabsTrigger>
            <TabsTrigger value="faq">FAQ</TabsTrigger>
            <TabsTrigger value="privacy">Privacy policy</TabsTrigger>
            <TabsTrigger value="terms">Booking terms</TabsTrigger>
            <TabsTrigger value="footer">Footer</TabsTrigger>
          </TabsList>
          <TabsContent value="hero">
            <HeroEditor content={content} />
          </TabsContent>
          <TabsContent value="home">
            <HomeEditor content={content} />
          </TabsContent>
          <TabsContent value="faq">
            <FaqEditor content={content} />
          </TabsContent>
          <TabsContent value="privacy">
            <LegalEditor
              contentKey="privacy_policy"
              title="Privacy policy"
              description="Sections shown on /privacy. Write in plain language for customers."
              content={content}
            />
          </TabsContent>
          <TabsContent value="terms">
            <LegalEditor
              contentKey="booking_terms"
              title="Booking terms"
              description="Sections shown on /terms. Consider legal review before publishing changes."
              content={content}
            />
          </TabsContent>
          <TabsContent value="footer">
            <FooterEditor content={content} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
