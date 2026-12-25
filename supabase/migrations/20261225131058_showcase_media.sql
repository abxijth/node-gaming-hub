alter table public.gallery_items
  alter column image_url drop not null,
  add column video_url text,
  add constraint gallery_item_has_media check (image_url is not null or video_url is not null);

-- Preserve existing gallery images and allow lightweight walkthrough clips.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets
    set file_size_limit = 26214400,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
    where id = 'gallery';
  end if;
end $$;
