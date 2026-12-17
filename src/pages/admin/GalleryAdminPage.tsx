import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Pencil, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { AdminPageHeader, EmptyBlock, ErrorBlock, LoadingBlock } from '@/components/admin/ui';
import { friendlyError } from '@/lib/admin';
import { supabase } from '@/lib/supabase';
import type { GalleryItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function extensionFor(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/gif') return 'gif';
  return 'jpg';
}

function GalleryEditorDialog({
  open,
  item,
  onOpenChange,
}: {
  open: boolean;
  item: GalleryItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('Hub');
  const [sortOrder, setSortOrder] = useState('0');
  const [published, setPublished] = useState(true);
  const [imageUrl, setImageUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(item?.title ?? '');
    setCaption(item?.caption ?? '');
    setCategory(item?.category ?? 'Hub');
    setSortOrder(String(item?.sort_order ?? 0));
    setPublished(item?.is_published ?? true);
    setImageUrl(item?.image_url ?? '');
    setFile(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = '';
  }, [open, item]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onPickFile = (picked: File | null) => {
    setError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(picked.type)) {
      setError('Choose a JPG, PNG, WebP or GIF image.');
      setFile(null);
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError('Image must be 5 MB or smaller.');
      setFile(null);
      return;
    }
    setFile(picked);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!title.trim()) throw new Error('Enter a title for the photo.');
      if (!file && !imageUrl.trim()) throw new Error('Choose an image file to upload or paste an image URL.');

      let finalUrl = imageUrl.trim();
      let storagePath = item?.storage_path ?? null;
      let uploadedPath: string | null = null;

      if (file) {
        const now = new Date();
        const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${extensionFor(file)}`;
        const { error: uploadError } = await supabase.storage.from('gallery').upload(path, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        });
        if (uploadError) throw new Error(friendlyError(uploadError, 'Could not upload the image. Check that the gallery bucket exists.'));
        const { data: urlData } = supabase.storage.from('gallery').getPublicUrl(path);
        finalUrl = urlData.publicUrl;
        storagePath = path;
        uploadedPath = path;
      }

      const payload = {
        title: title.trim(),
        caption: caption.trim() || null,
        image_url: finalUrl,
        storage_path: storagePath,
        category: category.trim() || 'Hub',
        sort_order: Number(sortOrder) || 0,
        is_published: published,
      };

      const { error: dbError } = item
        ? await supabase.from('gallery_items').update(payload).eq('id', item.id)
        : await supabase.from('gallery_items').insert(payload);
      if (dbError) {
        if (uploadedPath) await supabase.storage.from('gallery').remove([uploadedPath]);
        throw dbError;
      }

      if (uploadedPath && item?.storage_path && item.storage_path !== uploadedPath) {
        await supabase.storage.from('gallery').remove([item.storage_path]).catch(() => undefined);
      }

      toast.success(item ? 'Gallery item updated.' : 'Photo added to gallery.');
      void queryClient.invalidateQueries({ queryKey: ['admin-gallery'] });
      void queryClient.invalidateQueries({ queryKey: ['site-data'] });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const preview = previewUrl ?? (imageUrl.trim() ? imageUrl.trim() : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? 'Edit gallery item' : 'Add gallery photo'}</DialogTitle>
          <DialogDescription>Upload a photo to the public gallery (max 5 MB, JPG/PNG/WebP/GIF).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="gal-title">Title</Label>
            <Input id="gal-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="gal-caption">Caption (optional)</Label>
            <Textarea id="gal-caption" rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="gal-category">Category</Label>
            <Input id="gal-category" placeholder="Hub, PC Arena, Tournaments…" value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="gal-sort">Sort order</Label>
            <Input id="gal-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="gal-file">Upload image</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                id="gal-file"
                type="file"
                accept={ALLOWED_TYPES.join(',')}
                className="sr-only"
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
              <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Choose image
              </Button>
              <span className="text-xs text-muted-foreground">{file ? file.name : 'No file chosen'}</span>
            </div>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="gal-url">…or image URL</Label>
            <Input
              id="gal-url"
              placeholder="https://…"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                if (e.target.value) setFile(null);
              }}
              disabled={Boolean(file)}
            />
            <p className="text-xs text-muted-foreground">If you upload a file it replaces the URL.</p>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] px-3 py-2.5 sm:col-span-2">
            <Label htmlFor="gal-published">Published on website</Label>
            <Switch id="gal-published" checked={published} onCheckedChange={setPublished} />
          </div>
          {preview && (
            <div className="overflow-hidden rounded-xl border border-white/[0.08] sm:col-span-2">
              <img src={preview} alt="Preview" className="max-h-56 w-full object-cover" />
            </div>
          )}
        </div>
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {item ? 'Save changes' : 'Add photo'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function GalleryAdminPage() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<GalleryItem | null>(null);

  const galleryQuery = useQuery({
    queryKey: ['admin-gallery'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gallery_items')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as GalleryItem[];
    },
  });

  const togglePublished = async (item: GalleryItem) => {
    const { error } = await supabase.from('gallery_items').update({ is_published: !item.is_published }).eq('id', item.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['admin-gallery'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const removeItem = async (item: GalleryItem) => {
    if (!window.confirm(`Delete “${item.title}” from the gallery?`)) return;
    const { error } = await supabase.from('gallery_items').delete().eq('id', item.id);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    if (item.storage_path) {
      await supabase.storage.from('gallery').remove([item.storage_path]).catch(() => undefined);
    }
    toast.success('Gallery item deleted.');
    void queryClient.invalidateQueries({ queryKey: ['admin-gallery'] });
    void queryClient.invalidateQueries({ queryKey: ['site-data'] });
  };

  const items = galleryQuery.data ?? [];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Gallery"
        description="Upload and organise photos shown on the public gallery page. Images are stored in the Supabase Storage gallery bucket."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void galleryQuery.refetch()} disabled={galleryQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${galleryQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add photo
            </Button>
          </>
        }
      />

      {galleryQuery.isLoading && <LoadingBlock label="Loading gallery…" />}
      {galleryQuery.isError && <ErrorBlock message={friendlyError(galleryQuery.error)} onRetry={() => void galleryQuery.refetch()} />}

      {galleryQuery.data && (items.length === 0 ? (
        <EmptyBlock
          title="No gallery photos yet"
          description="Upload photos of the hub, sessions and tournaments to bring the website to life."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <ImagePlus className="h-4 w-4" /> Add photo
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="surface overflow-hidden">
              <div className="relative aspect-[4/3] bg-white/[0.03]">
                <img src={item.image_url} alt={item.title} className="h-full w-full object-cover" loading="lazy" />
                {!item.is_published && (
                  <span className="absolute left-3 top-3 rounded-full border border-zinc-500/40 bg-black/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                    Hidden
                  </span>
                )}
              </div>
              <div className="space-y-3 p-4">
                <div>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.category} · order {item.sort_order}</p>
                  {item.caption && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.caption}</p>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={item.is_published} onCheckedChange={() => void togglePublished(item)} aria-label={`Publish ${item.title}`} />
                    {item.is_published ? 'Published' : 'Hidden'}
                  </label>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(item);
                        setEditorOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" className={cn('text-rose-300')} onClick={() => void removeItem(item)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">{items.length} photo{items.length === 1 ? '' : 's'} total.</p>

      <GalleryEditorDialog open={editorOpen} item={editing} onOpenChange={setEditorOpen} />
    </div>
  );
}
