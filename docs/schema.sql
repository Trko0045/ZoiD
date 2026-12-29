-- ZoiD database. Run once in the SQL editor of a NEW, empty Supabase project.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (length(full_name) between 1 and 100),
  email text not null,
  phone text not null check (length(phone) between 3 and 30),
  address text not null check (length(address) between 1 and 200),
  postcode text not null check (length(postcode) between 1 and 20),
  city text not null check (length(city) between 1 and 100),
  country text not null check (length(country) between 1 and 60),
  backup_phone text check (length(backup_phone) <= 30)
);

create table public.animals (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles on delete cascade,
  tag_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  -- locked after creation
  name text not null check (length(name) between 1 and 60),
  species text not null check (length(species) <= 30),
  breed text check (length(breed) <= 60),
  sex text check (length(sex) <= 10),
  born date,
  colour text check (length(colour) <= 100),
  chip text unique check (chip ~ '^[0-9]{15}$'),
  -- changeable by the owner
  photo_path text check (photo_path is null or photo_path like owner::text || '/%'),
  notes text check (length(notes) <= 300),
  show_phone boolean not null default false,
  missing boolean not null default false,
  missing_message text check (length(missing_message) <= 300),
  created_at timestamptz not null default now()
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references public.animals on delete cascade,
  created_at timestamptz not null default now(),
  auto boolean not null default false,
  message text check (length(message) <= 500),
  finder_contact text check (length(finder_contact) <= 100),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accuracy double precision check (accuracy >= 0)
);

-- Profile is created by the database at sign-up and can't be edited afterwards
create function public.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := new.raw_user_meta_data;
begin
  insert into public.profiles values (new.id, m->>'full_name', new.email, m->>'phone', m->>'address',
    m->>'postcode', m->>'city', m->>'country', nullif(m->>'backup_phone', ''));
  return new;
end $$;
create trigger zio_new_user after insert on auth.users for each row execute function public.new_user();

-- Permissions: take everything away, then give back only what is needed
alter table public.profiles enable row level security;
alter table public.animals enable row level security;
alter table public.requests enable row level security;
revoke all on public.profiles, public.animals, public.requests from anon, authenticated;

grant select on public.profiles to authenticated;
grant select, delete on public.animals to authenticated;
grant insert (name, species, breed, sex, born, colour, chip, photo_path, notes, show_phone) on public.animals to authenticated;
grant update (photo_path, notes, show_phone, missing, missing_message) on public.animals to authenticated;
grant select, delete on public.requests to authenticated;

create policy own_profile on public.profiles for select to authenticated using (id = auth.uid());
create policy own_animals on public.animals for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy own_requests on public.requests for all to authenticated
  using (exists (select 1 from public.animals a where a.id = animal_id and a.owner = auth.uid()));

-- The only two things a finder (not logged in) can do, both need the secret tag code
create function public.get_tag(p_code text)
returns table (name text, species text, breed text, sex text, colour text, notes text,
  photo_path text, missing boolean, missing_message text, phone text)
language sql stable security definer set search_path = '' as $$
  select a.name, a.species, a.breed, a.sex, a.colour, a.notes, a.photo_path, a.missing,
    case when a.missing then a.missing_message end,
    case when a.show_phone then p.phone end
  from public.animals a join public.profiles p on p.id = a.owner
  where a.tag_code = p_code
$$;

create function public.send_request(p_code text, p_auto boolean, p_message text default null,
  p_contact text default null, p_lat double precision default null,
  p_lng double precision default null, p_accuracy double precision default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.animals;
begin
  select * into a from public.animals where tag_code = p_code for update;
  if not found then raise exception 'Unknown tag'; end if;
  if p_auto and not a.missing then return; end if;
  -- spam limit per animal
  if (select count(*) from public.requests r where r.animal_id = a.id
      and r.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many requests, try again later';
  end if;
  insert into public.requests (animal_id, auto, message, finder_contact, lat, lng, accuracy)
  values (a.id, p_auto, p_message, p_contact, p_lat, p_lng, p_accuracy);
end $$;

revoke execute on function public.new_user() from public, anon, authenticated;
revoke execute on function public.get_tag(text) from public;
revoke execute on function public.send_request(text, boolean, text, text, double precision, double precision, double precision) from public;
grant execute on function public.get_tag(text) to anon, authenticated;
grant execute on function public.send_request(text, boolean, text, text, double precision, double precision, double precision) to anon, authenticated;

-- Pictures: anyone with the exact link can view, only the owner can add or remove
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 1048576, array['image/jpeg']);
create policy zio_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy zio_photo_add on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy zio_photo_remove on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
