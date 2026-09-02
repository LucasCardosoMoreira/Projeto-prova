create type public.notebook_cover_type as enum ('color', 'image', 'template');
create type public.notebook_page_type as enum ('a4', 'a3', 'a5', 'letter', 'legal', 'square', '16_9', '4_3', 'custom', 'infinite', 'pdf');
create type public.notebook_orientation as enum ('portrait', 'landscape');
create type public.notebook_background_type as enum ('blank', 'ruled', 'grid', 'dotted', 'dark');
create type public.notebook_source_type as enum ('blank', 'pdf_page', 'template');
create type public.notebook_element_type as enum ('stroke', 'highlight', 'text', 'image', 'pdf_page', 'youtube', 'shape', 'sticky_note', 'link');
create type public.notebook_file_type as enum ('image', 'pdf', 'thumbnail', 'export');

create table public.notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text,
  category text,
  cover_type public.notebook_cover_type not null default 'color',
  cover_value text not null default '#4f46e5',
  icon text not null default 'BookOpen',
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.notebook_sections (
  id uuid primary key default gen_random_uuid(),
  notebook_id uuid not null references public.notebooks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  position integer not null default 1 check (position > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notebook_files (
  id uuid primary key default gen_random_uuid(),
  notebook_id uuid not null references public.notebooks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_bucket text not null default 'notebook-files',
  storage_path text not null,
  file_type public.notebook_file_type not null,
  mime_type text not null,
  original_name text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  checksum text,
  created_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);

create table public.notebook_pages (
  id uuid primary key default gen_random_uuid(),
  notebook_id uuid not null references public.notebooks(id) on delete cascade,
  section_id uuid references public.notebook_sections(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Página',
  page_type public.notebook_page_type not null,
  width numeric,
  height numeric,
  unit text not null check (unit in ('mm', 'px', 'world')),
  orientation public.notebook_orientation,
  background_type public.notebook_background_type not null default 'blank',
  position integer not null default 1 check (position > 0),
  source_type public.notebook_source_type not null default 'blank',
  source_file_id uuid references public.notebook_files(id) on delete set null,
  source_pdf_page integer check (source_pdf_page is null or source_pdf_page > 0),
  viewport_x numeric not null default 0,
  viewport_y numeric not null default 0,
  viewport_zoom numeric not null default 1 check (viewport_zoom > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((page_type = 'infinite' and unit = 'world') or (page_type <> 'infinite' and width > 0 and height > 0))
);

create table public.page_elements (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.notebook_pages(id) on delete cascade,
  notebook_id uuid not null references public.notebooks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  element_type public.notebook_element_type not null,
  x numeric not null,
  y numeric not null,
  width numeric,
  height numeric,
  rotation numeric not null default 0,
  z_index integer not null default 1,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index notebooks_user_updated_idx on public.notebooks(user_id, updated_at desc) where deleted_at is null;
create index notebook_sections_notebook_position_idx on public.notebook_sections(notebook_id, position);
create index notebook_pages_notebook_position_idx on public.notebook_pages(notebook_id, position) where deleted_at is null;
create index notebook_elements_page_z_index_idx on public.page_elements(page_id, z_index) where deleted_at is null;
create index notebook_files_notebook_idx on public.notebook_files(notebook_id, created_at desc);

create function public.is_notebook_owner(target_notebook_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.notebooks
    where id = target_notebook_id
      and user_id = (select auth.uid())
  );
$$;

create trigger notebooks_touch_updated_at before update on public.notebooks for each row execute function public.touch_updated_at();
create trigger notebook_sections_touch_updated_at before update on public.notebook_sections for each row execute function public.touch_updated_at();
create trigger notebook_pages_touch_updated_at before update on public.notebook_pages for each row execute function public.touch_updated_at();
create trigger page_elements_touch_updated_at before update on public.page_elements for each row execute function public.touch_updated_at();

alter table public.notebooks enable row level security;
alter table public.notebook_sections enable row level security;
alter table public.notebook_pages enable row level security;
alter table public.page_elements enable row level security;
alter table public.notebook_files enable row level security;

create policy "Users manage own notebooks" on public.notebooks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage own notebook sections" on public.notebook_sections for all to authenticated
  using ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id))
  with check ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id));
create policy "Users manage own notebook pages" on public.notebook_pages for all to authenticated
  using ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id))
  with check ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id));
create policy "Users manage own page elements" on public.page_elements for all to authenticated
  using ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id))
  with check ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id));
create policy "Users manage own notebook files" on public.notebook_files for all to authenticated
  using ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id))
  with check ((select auth.uid()) = user_id and public.is_notebook_owner(notebook_id));

grant select, insert, update, delete on public.notebooks, public.notebook_sections, public.notebook_pages, public.page_elements, public.notebook_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notebook-files', 'notebook-files', false, 52428800, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can read own notebook objects" on storage.objects for select to authenticated
  using (bucket_id = 'notebook-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can upload own notebook objects" on storage.objects for insert to authenticated
  with check (bucket_id = 'notebook-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can update own notebook objects" on storage.objects for update to authenticated
  using (bucket_id = 'notebook-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'notebook-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can delete own notebook objects" on storage.objects for delete to authenticated
  using (bucket_id = 'notebook-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
