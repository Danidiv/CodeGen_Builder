-- Image library: lets a signed-in user upload photos for the sites they build.
-- Run once in the Supabase SQL Editor (safe to run again). Needs the tables from schema.sql and admin.sql.
--   * a PUBLIC bucket "user-images" (the sites show the photos straight from it)
--   * only JPG, PNG, WebP and GIF, at most 5 MB per file (the app shrinks photos before uploading)
--   * every user can only write inside their own folder  <user id>/<project id>/<file>
--   * a space limit per user: 100 MB free, 1 GB Pro; banned users cannot upload

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-images', 'user-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- Space limit in bytes for the signed-in user.
create or replace function public.image_limit_bytes()
returns bigint
language sql stable security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.user_settings s where s.user_id = auth.uid() and s.plan = 'pro')
      then 1073741824::bigint   -- 1 GB
    else 104857600::bigint      -- 100 MB
  end
$$;

-- Bytes used by the signed-in user.
create or replace function public.my_image_usage()
returns bigint
language sql stable security definer
set search_path = public, storage
as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
  from storage.objects o
  where o.bucket_id = 'user-images'
    and (storage.foldername(o.name))[1] = auth.uid()::text
$$;

-- Banned users may not upload.
create or replace function public.can_upload_images()
returns boolean
language sql stable security definer
set search_path = public, storage
as $$
  select auth.uid() is not null
     and not exists (select 1 from public.user_settings s where s.user_id = auth.uid() and s.banned)
     and public.my_image_usage() < public.image_limit_bytes()
$$;

revoke all on function public.image_limit_bytes() from public, anon;
revoke all on function public.my_image_usage() from public, anon;
revoke all on function public.can_upload_images() from public, anon;
grant execute on function public.image_limit_bytes() to authenticated;
grant execute on function public.my_image_usage() to authenticated;
grant execute on function public.can_upload_images() to authenticated;

drop policy if exists "user-images list own" on storage.objects;
drop policy if exists "user-images upload own" on storage.objects;
drop policy if exists "user-images delete own" on storage.objects;

create policy "user-images list own" on storage.objects
  for select to authenticated
  using (bucket_id = 'user-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "user-images upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'user-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.can_upload_images()
  );

create policy "user-images delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'user-images' and (storage.foldername(name))[1] = auth.uid()::text);
