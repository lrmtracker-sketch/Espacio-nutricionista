insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'patient-images',
  'patient-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Patient images: owner can read" on storage.objects;
create policy "Patient images: owner can read"
on storage.objects for select to authenticated
using (
  bucket_id = 'patient-images'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  and (select auth.jwt() ->> 'iss') = 'https://securetoken.google.com/espacio-nutricionista'
  and (select auth.jwt() ->> 'aud') = 'espacio-nutricionista'
);

drop policy if exists "Patient images: owner can upload" on storage.objects;
create policy "Patient images: owner can upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'patient-images'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  and (select auth.jwt() ->> 'iss') = 'https://securetoken.google.com/espacio-nutricionista'
  and (select auth.jwt() ->> 'aud') = 'espacio-nutricionista'
);

drop policy if exists "Patient images: owner can delete" on storage.objects;
create policy "Patient images: owner can delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'patient-images'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  and (select auth.jwt() ->> 'iss') = 'https://securetoken.google.com/espacio-nutricionista'
  and (select auth.jwt() ->> 'aud') = 'espacio-nutricionista'
);
