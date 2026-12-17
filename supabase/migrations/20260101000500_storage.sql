-- ============================================================================
-- Supabase Storage: public 'gallery' bucket, owner-only writes
-- Wrapped in a guard so the migration can also run on plain PostgreSQL in tests.
-- ============================================================================
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage')
     and to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('gallery', 'gallery', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
    on conflict (id) do update
      set public = true,
          file_size_limit = 5242880,
          allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  end if;

  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "gallery_public_read" on storage.objects';
    execute 'create policy "gallery_public_read" on storage.objects for select to anon, authenticated using (bucket_id = ''gallery'')';
    execute 'drop policy if exists "gallery_owner_insert" on storage.objects';
    execute 'create policy "gallery_owner_insert" on storage.objects for insert to authenticated with check (bucket_id = ''gallery'' and is_owner())';
    execute 'drop policy if exists "gallery_owner_update" on storage.objects';
    execute 'create policy "gallery_owner_update" on storage.objects for update to authenticated using (bucket_id = ''gallery'' and is_owner()) with check (bucket_id = ''gallery'' and is_owner())';
    execute 'drop policy if exists "gallery_owner_delete" on storage.objects';
    execute 'create policy "gallery_owner_delete" on storage.objects for delete to authenticated using (bucket_id = ''gallery'' and is_owner())';
  end if;
end $$;
