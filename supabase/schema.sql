-- Open Video Studio base schema. Run in a fresh Supabase SQL editor.
create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('user', 'admin', 'super_admin');
exception when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text,
  role public.app_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled video',
  prompt text not null default '',
  language_code text not null default 'ta-IN',
  aspect_ratio text not null default '16:9' check (aspect_ratio in ('16:9','9:16','1:1')),
  target_duration_seconds integer not null default 300 check (target_duration_seconds between 1 and 21600),
  voice_provider text not null default 'sarvam' check (voice_provider in ('sarvam','elevenlabs')),
  reference_video_path text,
  reference_frame_paths text[] not null default '{}',
  reference_prompt text,
  status text not null default 'draft' check (status in ('draft','queued','planning','generating','rendering','completed','failed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects add column if not exists voice_provider text not null default 'sarvam';

create table if not exists public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('sarvam','elevenlabs')),
  encrypted_api_key text not null,
  voice_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, provider)
);

create table if not exists public.project_scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  scene_number integer not null check (scene_number > 0),
  narration_text text,
  visual_prompt text,
  duration_seconds numeric,
  status text not null default 'planned',
  asset_path text,
  audio_path text,
  video_path text,
  created_at timestamptz not null default now(),
  unique(project_id, scene_number)
);

create table if not exists public.video_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  scene_id uuid references public.project_scenes(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text,
  provider_job_id text,
  stage text not null default 'queued',
  progress integer not null default 0 check (progress between 0 and 100),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  key text primary key,
  value text not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists projects_owner_created_idx on public.projects(owner_id, created_at desc);
create index if not exists project_scenes_project_scene_idx on public.project_scenes(project_id, scene_number);
create index if not exists video_jobs_owner_created_idx on public.video_jobs(owner_id, created_at desc);
create index if not exists video_jobs_project_idx on public.video_jobs(project_id);
create index if not exists video_jobs_scene_idx on public.video_jobs(scene_id);
create index if not exists admin_audit_logs_actor_idx on public.admin_audit_logs(actor_id);
create index if not exists admin_audit_created_idx on public.admin_audit_logs(created_at desc);
create index if not exists platform_settings_updated_by_idx on public.platform_settings(updated_by);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id, email, display_name, role)
  values(new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name',''), 'user')
  on conflict(id) do update set email = excluded.email;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('admin'::public.app_role, 'super_admin'::public.app_role)
  );
$$;
revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

create or replace function private.is_platform_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'super_admin'::public.app_role
  );
$$;
revoke all on function private.is_platform_super_admin() from public;
grant execute on function private.is_platform_super_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_scenes enable row level security;
alter table public.video_jobs enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.provider_connections enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles
for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Admins read profiles" on public.profiles;
create policy "Admins read profiles" on public.profiles
for select to authenticated using ((select private.is_platform_admin()));
drop policy if exists "Super admins update user roles" on public.profiles;
create policy "Super admins update user roles" on public.profiles
for update to authenticated
using ((select private.is_platform_super_admin()) and id <> (select auth.uid()))
with check ((select private.is_platform_super_admin()) and id <> (select auth.uid()) and role in ('user'::public.app_role, 'admin'::public.app_role));

drop policy if exists "Users manage their own projects" on public.projects;
create policy "Users manage their own projects" on public.projects
for all to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners read scenes" on public.project_scenes;
create policy "Owners read scenes" on public.project_scenes
for select to authenticated
using (exists (select 1 from public.projects p where p.id = project_scenes.project_id and p.owner_id = (select auth.uid())));
drop policy if exists "Owners insert scenes" on public.project_scenes;
create policy "Owners insert scenes" on public.project_scenes
for insert to authenticated
with check (exists (select 1 from public.projects p where p.id = project_scenes.project_id and p.owner_id = (select auth.uid())));
drop policy if exists "Owners update scenes" on public.project_scenes;
create policy "Owners update scenes" on public.project_scenes
for update to authenticated
using (exists (select 1 from public.projects p where p.id = project_scenes.project_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.projects p where p.id = project_scenes.project_id and p.owner_id = (select auth.uid())));
drop policy if exists "Owners delete scenes" on public.project_scenes;
create policy "Owners delete scenes" on public.project_scenes
for delete to authenticated
using (exists (select 1 from public.projects p where p.id = project_scenes.project_id and p.owner_id = (select auth.uid())));

drop policy if exists "Users manage own provider connections" on public.provider_connections;
create policy "Users manage own provider connections" on public.provider_connections
for all to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

drop policy if exists "Users read their own video jobs" on public.video_jobs;
create policy "Users read their own video jobs" on public.video_jobs
for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "Users create their own video jobs" on public.video_jobs;
create policy "Users create their own video jobs" on public.video_jobs
for insert to authenticated with check ((select auth.uid()) = owner_id and exists (select 1 from public.projects p where p.id = video_jobs.project_id and p.owner_id = (select auth.uid())));
drop policy if exists "Users update their own video jobs" on public.video_jobs;
create policy "Users update their own video jobs" on public.video_jobs
for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id and exists (select 1 from public.projects p where p.id = video_jobs.project_id and p.owner_id = (select auth.uid())));

drop policy if exists "Admins read platform settings" on public.platform_settings;
create policy "Admins read platform settings" on public.platform_settings
for select to authenticated using ((select private.is_platform_admin()));
drop policy if exists "Admins update platform settings" on public.platform_settings;
create policy "Admins update platform settings" on public.platform_settings
for update to authenticated using ((select private.is_platform_admin()))
with check ((select private.is_platform_admin()));

drop policy if exists "Admins read audit logs" on public.admin_audit_logs;
create policy "Admins read audit logs" on public.admin_audit_logs
for select to authenticated using ((select private.is_platform_admin()));
drop policy if exists "Admins insert audit logs" on public.admin_audit_logs;
create policy "Admins insert audit logs" on public.admin_audit_logs
for insert to authenticated with check ((select private.is_platform_admin()) and actor_id = (select auth.uid()));

grant select, insert, update, delete on public.profiles, public.projects, public.project_scenes, public.video_jobs, public.platform_settings, public.admin_audit_logs, public.provider_connections to authenticated;
grant usage, select on sequence public.admin_audit_logs_id_seq to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('studio-media', 'studio-media', false, 2147483648, array['video/mp4','video/webm','video/quicktime','video/x-matroska','video/x-msvideo','video/mpeg','video/3gpp','audio/mpeg','audio/wav','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
update storage.buckets set allowed_mime_types = array['video/mp4','video/webm','video/quicktime','video/x-matroska','video/x-msvideo','video/mpeg','video/3gpp','audio/mpeg','audio/wav','image/png','image/jpeg','image/webp'] where id = 'studio-media';

drop policy if exists "Users upload own studio media" on storage.objects;
create policy "Users upload own studio media" on storage.objects
for insert to authenticated with check (bucket_id = 'studio-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users read own studio media" on storage.objects;
create policy "Users read own studio media" on storage.objects
for select to authenticated using (bucket_id = 'studio-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users delete own studio media" on storage.objects;
create policy "Users delete own studio media" on storage.objects
for delete to authenticated using (bucket_id = 'studio-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
