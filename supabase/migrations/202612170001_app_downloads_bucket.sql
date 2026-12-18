-- Apply this migration in the Supabase SQL editor to host public desktop installers
-- in the "app-downloads" bucket. (Note: Supabase Free plan limits objects to 50 MB;
-- Electron installers are typically ~70-120 MB, so Pro plan or GitHub Releases is recommended.)

insert into storage.buckets (id, name, public)
values ('app-downloads', 'app-downloads', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can download Autoledger installers" on storage.objects;
create policy "Public can download Autoledger installers"
    on storage.objects for select to public
    using (bucket_id = 'app-downloads');
