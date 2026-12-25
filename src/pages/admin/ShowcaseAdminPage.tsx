import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Film, ImageIcon, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { friendlyError } from '@/lib/admin';
import { showcaseBucket, showcaseFileTypes, useShowcase } from '@/lib/showcase';
import { supabase } from '@/lib/supabase';
import type { GalleryItem } from '@/lib/types';

const ownedUpload = /^showcase\/[a-f0-9-]+\.(jpg|png|webp|gif|mp4|webm)$/;

export function ShowcaseAdminPage() {
  const showcase = useShowcase(true);
  const client = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose a photo or video.');
      const extension = showcaseFileTypes[file.type];
      if (!extension) throw new Error('Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file.');
      const video = file.type.startsWith('video/');
      const limit = video ? 25 : 5;
      if (!file.size || file.size > limit * 1024 * 1024) {
        throw new Error(`Choose a ${video ? 'video' : 'photo'} up to ${limit} MB.`);
      }
      const id = crypto.randomUUID();
      const path = `showcase/${id}.${extension}`;
      const { error: storageError } = await showcaseBucket.upload(path, file);
      if (storageError) throw storageError;

      const { data: { publicUrl } } = showcaseBucket.getPublicUrl(path);
      const { error } = await supabase.from('gallery_items').insert({
        id, title: title.trim() || null, caption: caption.trim() || null, storage_path: path,
        image_url: video ? null : publicUrl, video_url: video ? publicUrl : null, is_published: true,
      });
      if (error) {
        // Check visibility before cleanup in case the insert committed but its response was lost.
        const { data: saved, error: lookupError } = await supabase.from('gallery_items').select('id').eq('id', id).maybeSingle();
        if (saved) return;
        if (!lookupError) await showcaseBucket.remove([path]);
        throw error;
      }
    },
    onSuccess: () => {
      setTitle('');
      setCaption('');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      void client.invalidateQueries({ queryKey: ['showcase'] });
      toast.success('Published to Showcase.');
    },
    onError: () => { void client.invalidateQueries({ queryKey: ['showcase'] }); },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('gallery_items').delete().eq('id', id).select('storage_path').maybeSingle();
      if (error) throw error;
      if (!data?.storage_path || !ownedUpload.test(data.storage_path)) return true;
      const { error: storageError } = await showcaseBucket.remove([data.storage_path]);
      return !storageError;
    },
    onSuccess: (fileRemoved, id) => {
      client.setQueriesData<GalleryItem[]>({ queryKey: ['showcase'] }, (items) => items?.filter((item) => item.id !== id));
      if (fileRemoved) toast.success('Removed from Showcase.');
      else toast.warning('Removed from Showcase, but the stored file could not be deleted.');
    },
    onSettled: () => { void client.invalidateQueries({ queryKey: ['showcase'] }); },
    onError: (error) => toast.error(friendlyError(error, 'Could not remove the item.')),
  });

  return <div className="space-y-5">
    <AdminPageHeader title="Showcase" description="Upload photos and videos from the lounge. They appear on the public Showcase immediately." />
    <Button asChild variant="outline"><Link to="/showcase">View Showcase <ExternalLink aria-hidden="true" /></Link></Button>
    <Card className="p-5">
      <form className="grid max-w-xl gap-4" onSubmit={(event) => {
        event.preventDefault();
        if (!upload.isPending) upload.mutate();
      }}>
        <div className="space-y-2">
          <Label htmlFor="showcase-file">Photo or video</Label>
          <Input id="showcase-file" ref={fileInput} type="file" required disabled={upload.isPending}
            accept={Object.keys(showcaseFileTypes).join(',')} aria-describedby="showcase-upload-limits"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <p id="showcase-upload-limits" className="text-xs text-muted-foreground">
            JPEG, PNG, WebP or GIF up to 5 MB. MP4 or WebM up to 25 MB.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="showcase-title">Title (optional)</Label>
          <Input id="showcase-title" maxLength={120} disabled={upload.isPending}
            value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="showcase-caption">Caption (optional)</Label>
          <Textarea id="showcase-caption" rows={2} maxLength={500} disabled={upload.isPending}
            value={caption} onChange={(event) => setCaption(event.target.value)} />
        </div>
        {upload.isError && <p role="alert" className="text-sm text-destructive">{friendlyError(upload.error)}</p>}
        <div><Button disabled={upload.isPending} type="submit"><Upload aria-hidden="true" />
          {upload.isPending ? 'Publishing…' : 'Upload and publish'}
        </Button></div>
      </form>
    </Card>
    {showcase.isPending ? <LoadingBlock />
      : showcase.isError ? <ErrorBlock message={friendlyError(showcase.error)} onRetry={() => void showcase.refetch()} />
      : !showcase.data.length ? <EmptyBlock title="No media yet" description="Upload the first photo or video above." />
      : <div className="grid gap-3">
        {showcase.data.map((item) => {
          const label = item.title ?? (item.video_url ? 'Untitled video' : 'Untitled photo');
          return (
            <Card key={item.id} className="flex flex-wrap items-center gap-3 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent">
                {item.video_url ? <Film aria-hidden="true" className="size-5" /> : <ImageIcon aria-hidden="true" className="size-5" />}
              </span>
              <div className="min-w-0 flex-1 basis-28">
                <h2 className="break-words font-semibold">{label}</h2>
                {item.caption && <p className="break-words text-sm text-muted-foreground">{item.caption}</p>}
              </div>
              <Badge variant="secondary">{item.is_published ? 'Published' : 'Hidden'}</Badge>
              <Button variant="outline" size="sm" disabled={remove.isPending} className="text-destructive"
                aria-label={`Remove ${label}`} onClick={() => {
                  if (window.confirm(`Permanently remove “${label}” from Showcase?`)) remove.mutate(item.id);
                }}>Remove</Button>
            </Card>
          );
        })}
      </div>}
  </div>;
}
