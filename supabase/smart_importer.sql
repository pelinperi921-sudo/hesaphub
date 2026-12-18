-- HESAPHUB SMART IMPORTER için ek alanlar (Supabase SQL Editor'de bir kez çalıştırın)
alter table public.sources
  add column if not exists permission_verified boolean not null default false,
  add column if not exists permission_note text,
  add column if not exists access_from timestamptz,
  add column if not exists access_until timestamptz,
  add column if not exists images_allowed boolean not null default true,
  add column if not exists category text,
  add column if not exists delay_sec numeric not null default 3,
  add column if not exists last_block text;

alter table public.listings
  add column if not exists source_price numeric(12,2),
  add column if not exists old_price numeric(12,2),
  add column if not exists content_hash text,
  add column if not exists price_changed boolean not null default false,
  add column if not exists source_status text,          -- null | removed
  add column if not exists last_checked timestamptz;

create table if not exists public.import_runs (
  id bigint generated always as identity primary key,
  source_id bigint references sources on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  found int default 0, new int default 0, updated int default 0,
  duplicates int default 0, failed int default 0, removed int default 0,
  message text
);
alter table public.import_runs enable row level security;
drop policy if exists "aktarim admin" on public.import_runs;
create policy "aktarim admin" on public.import_runs for all using (is_admin()) with check (is_admin());

-- Yöneticinin izin aldığını bildirdiği kaynaklar
update public.sources set permission_verified = true,
  permission_note = coalesce(permission_note, 'Yönetici beyanı: site sahibinden izin alındı (18.12.2026)');
-- 
