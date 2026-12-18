-- =====================================================================
-- HESAPHUB – OTOMATİK TESLİMAT MODÜLÜ
-- Supabase SQL Editor'de bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- Teslimat bilgileri pgcrypto ile şifreli saklanır; anahtar API'ye kapalı
-- "hh_private" şemasındadır ve yalnızca aşağıdaki fonksiyonlar okuyabilir.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

create schema if not exists hh_private;
revoke all on schema hh_private from public, anon, authenticated;
create table if not exists hh_private.keys (name text primary key, value text not null);
insert into hh_private.keys(name, value)
  values ('delivery', encode(extensions.gen_random_bytes(32), 'base64'))
  on conflict (name) do nothing;

create or replace function hh_private.k() returns text
language sql stable security definer set search_path = hh_private as
$$ select value from hh_private.keys where name = 'delivery' $$;
revoke all on function hh_private.k() from public, anon, authenticated;

-- Komisyon vb. ayarlar
create table if not exists public.app_settings (key text primary key, value text not null);
insert into public.app_settings values ('commission_percent', '10'), ('delivery_view_hours', '72')
  on conflict (key) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists "ayar oku" on public.app_settings;
create policy "ayar oku" on public.app_settings for select using (true);
drop policy if exists "ayar admin" on public.app_settings;
create policy "ayar admin" on public.app_settings for all using (is_admin()) with check (is_admin());

-- İlan: teslimat türü ve stok sayacı
alter table public.listings
  add column if not exists delivery_type text not null default 'manual',
  add column if not exists stock_count int not null default 0,
  add column if not exists auto_paused boolean not null default false;
do $$ begin
  alter table public.listings add constraint listings_delivery_type_chk check (delivery_type in ('manual','auto'));
exception when duplicate_object then null; end $$;

-- Sipariş: tekrar satın almayı engelleyen idempotency anahtarı
alter table public.orders add column if not exists idem_key text;
create unique index if not exists orders_idem_uq on public.orders(buyer_id, idem_key) where idem_key is not null;

-- Stok: her kayıt şifreli, bir kez atanabilir
create table if not exists public.listing_stock (
  id bigint generated always as identity primary key,
  listing_id bigint not null references listings on delete cascade,
  payload bytea not null,                 -- şifreli teslimat bilgisi
  hint text not null,                     -- maskeli önizleme (ör. "us***")
  status text not null default 'available' check (status in ('available','assigned','revoked')),
  order_id bigint unique references orders on delete set null,
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  assigned_at timestamptz
);
create index if not exists listing_stock_avail on public.listing_stock(listing_id) where status = 'available';
alter table public.listing_stock enable row level security;
-- Kimse tabloyu doğrudan okuyamaz; satıcı/admin maskeli listeyi fonksiyonla alır.

create table if not exists public.deliveries (
  id bigint generated always as identity primary key,
  order_id bigint not null unique references orders on delete cascade,
  stock_id bigint unique references listing_stock on delete set null,
  status text not null default 'ready' check (status in ('ready','viewed','confirmed','failed','review')),
  expires_at timestamptz not null,
  view_count int not null default 0,
  first_viewed_at timestamptz,
  confirmed_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
alter table public.deliveries enable row level security;
drop policy if exists "teslimat alici" on public.deliveries;
create policy "teslimat alici" on public.deliveries for select
  using (is_admin() or exists (select 1 from orders o where o.id = order_id and o.buyer_id = auth.uid()));

create table if not exists public.delivery_logs (
  id bigint generated always as identity primary key,
  delivery_id bigint references deliveries on delete cascade,
  order_id bigint,
  user_id uuid,
  action text not null,     -- created | viewed | confirmed | reported | failed | stock_added | denied
  note text,
  at timestamptz not null default now()
);
alter table public.delivery_logs enable row level security;
drop policy if exists "log admin" on public.delivery_logs;
create policy "log admin" on public.delivery_logs for select using (is_admin());

-- ---------------------------------------------------------------- yardımcılar
create or replace function public.refresh_stock(p_listing bigint) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from listing_stock where listing_id = p_listing and status = 'available';
  update listings set stock_count = n,
    status = case when delivery_type = 'auto' and n = 0 and status = 'active' then 'hidden'
                  when delivery_type = 'auto' and n > 0 and auto_paused then 'active' else status end,
    auto_paused = case when delivery_type = 'auto' and n = 0 and status = 'active' then true
                       when n > 0 then false else auto_paused end,
    updated_at = now()
  where id = p_listing;
  return n;
end $$;
revoke all on function public.refresh_stock(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------- stok ekle
create or replace function public.add_stock(p_listing bigint, p_items text[]) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare l listings; it text; added int := 0;
begin
  select * into l from listings where id = p_listing;
  if not found then raise exception 'İlan bulunamadı'; end if;
  if not (is_admin() or l.seller_id = auth.uid()) then raise exception 'Yetkisiz'; end if;
  if l.delivery_type <> 'auto' then raise exception 'Bu ilan otomatik teslimatlı değil'; end if;
  foreach it in array coalesce(p_items, '{}') loop
    it := btrim(it);
    continue when it = '';
    if length(it) > 2000 then raise exception 'Bir stok kaydı en fazla 2000 karakter olabilir'; end if;
    insert into listing_stock(listing_id, payload, hint, created_by)
      values (p_listing, pgp_sym_encrypt(it, hh_private.k()), left(it, 2) || '***', auth.uid());
    added := added + 1;
  end loop;
  insert into delivery_logs(user_id, action, note) values (auth.uid(), 'stock_added', 'İlan #' || p_listing || ': ' || added);
  perform refresh_stock(p_listing);
  return added;
end $$;

create or replace function public.revoke_stock(p_stock bigint) returns void
language plpgsql security definer set search_path = public as $$
declare s listing_stock; l listings;
begin
  select * into s from listing_stock where id = p_stock for update;
  select * into l from listings where id = s.listing_id;
  if not (is_admin() or l.seller_id = auth.uid()) then raise exception 'Yetkisiz'; end if;
  if s.status <> 'available' then raise exception 'Atanmış stok silinemez'; end if;
  update listing_stock set status = 'revoked' where id = p_stock;
  perform refresh_stock(s.listing_id);
end $$;

-- Maskeli stok listesi (satıcı kendi ilanı, admin hepsi)
create or replace function public.list_stock(p_listing bigint)
returns table(id bigint, hint text, status text, order_id bigint, created_at timestamptz, assigned_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or exists (select 1 from listings where listings.id = p_listing and seller_id = auth.uid())) then
    raise exception 'Yetkisiz'; end if;
  return query select s.id, s.hint, s.status, s.order_id, s.created_at, s.assigned_at
    from listing_stock s where s.listing_id = p_listing order by s.id desc;
end $$;

-- ---------------------------------------------------------------- satın alma (manuel + otomatik)
drop function if exists public.buy_listing(bigint);
create or replace function public.buy_listing(p_listing bigint, p_idem text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare l listings; bal numeric; oid bigint; st listing_stock; hrs int; did bigint;
begin
  if auth.uid() is null then raise exception 'Giriş yapmalısınız'; end if;
  -- aynı istek tekrar gelirse aynı siparişi döndür (idempotency)
  if p_idem is not null then
    select id into oid from orders where buyer_id = auth.uid() and idem_key = p_idem;
    if found then return oid; end if;
  end if;

  select * into l from listings where id = p_listing and status = 'active' for update;
  if not found then raise exception 'İlan satışta değil'; end if;
  if l.seller_id = auth.uid() then raise exception 'Kendi ilanınızı alamazsınız'; end if;

  if l.delivery_type = 'auto' then
    select * into st from listing_stock where listing_id = l.id and status = 'available'
      order by id limit 1 for update skip locked;
    if not found then
      perform refresh_stock(l.id);
      raise exception 'Stok tükendi';
    end if;
  end if;

  select balance into bal from profiles where id = auth.uid() for update;
  if bal < l.price then raise exception 'Yetersiz bakiye'; end if;

  update profiles set balance = balance - l.price where id = auth.uid();
  insert into wallet_tx(user_id, amount, type, note) values (auth.uid(), -l.price, 'purchase', 'İlan #' || l.id);
  insert into orders(listing_id, buyer_id, seller_id, title, price, idem_key, status)
    values (l.id, auth.uid(), l.seller_id, l.title, l.price, p_idem,
            case when l.delivery_type = 'auto' then 'delivered' else 'paid' end)
    returning id into oid;

  if l.delivery_type = 'auto' then
    update listing_stock set status = 'assigned', order_id = oid, assigned_at = now() where id = st.id;
    select coalesce(value::int, 72) into hrs from app_settings where key = 'delivery_view_hours';
    insert into deliveries(order_id, stock_id, expires_at)
      values (oid, st.id, now() + make_interval(hours => coalesce(hrs, 72))) returning id into did;
    insert into delivery_logs(delivery_id, order_id, user_id, action) values (did, oid, auth.uid(), 'created');
    perform refresh_stock(l.id);
    insert into notifications(user_id, title, body, link)
      values (auth.uid(), 'Teslimatınız hazır ⚡', l.title || ' — bilgileri sipariş sayfanızdan görebilirsiniz.', '#/siparis/' || oid);
  else
    update listings set status = 'sold', updated_at = now() where id = l.id;
    insert into notifications(user_id, title, body, link)
      values (auth.uid(), 'Siparişiniz alındı', l.title || ' — teslimat hazırlanıyor.', '#/siparis/' || oid);
  end if;

  insert into notifications(for_admin, title, body, link)
    values (true, 'Yeni satış #' || oid || case when l.delivery_type = 'auto' then ' (otomatik)' else '' end,
            l.title || ' — ' || l.price || ' ₺', '#/siparisler');
  if l.seller_id is not null then
    insert into notifications(user_id, title, body, link) values (l.seller_id, 'İlanınız satıldı', l.title, '#/ilanlarim');
  end if;
  return oid;
end $$;

-- ---------------------------------------------------------------- alıcı: bilgileri görüntüle
create or replace function public.reveal_delivery(p_order bigint) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare o orders; d deliveries; s listing_stock; txt text;
begin
  select * into o from orders where id = p_order;
  if not found or o.buyer_id is distinct from auth.uid() then
    insert into delivery_logs(order_id, user_id, action, note) values (p_order, auth.uid(), 'denied', 'yetkisiz görüntüleme');
    return '__ERR__:Yetkisiz';  -- hata fırlatılmaz ki deneme kaydı silinmesin
  end if;
  select * into d from deliveries where order_id = p_order for update;
  if not found then raise exception 'Bu siparişte otomatik teslimat yok'; end if;
  if d.status in ('failed','review') then raise exception 'Teslimat incelemede'; end if;
  if now() > d.expires_at then
    insert into delivery_logs(delivery_id, order_id, user_id, action, note) values (d.id, p_order, auth.uid(), 'denied', 'süre doldu');
    return '__ERR__:Görüntüleme süresi doldu. Destek ekibine başvurun.';
  end if;
  select * into s from listing_stock where id = d.stock_id;
  if not found then
    update deliveries set status = 'review', error = 'stok kaydı yok' where id = d.id;
    update orders set status = 'disputed' where id = p_order;
    insert into delivery_logs(delivery_id, order_id, user_id, action, note) values (d.id, p_order, auth.uid(), 'failed', 'stok kaydı yok');
    insert into notifications(for_admin, title, body, link) values (true, 'Teslimat hatası #' || p_order, 'Stok kaydı bulunamadı', '#/teslimat');
    return '__ERR__:Teslimat incelemeye alındı, destek ekibi ilgileniyor.';
  end if;
  txt := pgp_sym_decrypt(s.payload, hh_private.k());
  update deliveries set view_count = view_count + 1, first_viewed_at = coalesce(first_viewed_at, now()),
    status = case when status = 'ready' then 'viewed' else status end where id = d.id;
  insert into delivery_logs(delivery_id, order_id, user_id, action) values (d.id, p_order, auth.uid(), 'viewed');
  return txt;
end $$;

-- ---------------------------------------------------------------- alıcı: onayla
create or replace function public.confirm_delivery(p_order bigint) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; d deliveries; pct numeric; net numeric;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.buyer_id is distinct from auth.uid() then raise exception 'Yetkisiz'; end if;
  if o.status not in ('delivered','paid') then raise exception 'Bu sipariş onaylanamaz'; end if;
  select * into d from deliveries where order_id = p_order for update;
  if found then
    if d.status in ('failed','review') then raise exception 'Teslimat incelemede'; end if;
    update deliveries set status = 'confirmed', confirmed_at = now() where id = d.id;
    insert into delivery_logs(delivery_id, order_id, user_id, action) values (d.id, p_order, auth.uid(), 'confirmed');
  end if;
  update orders set status = 'completed' where id = p_order;
  if o.seller_id is not null then
    select coalesce(value::numeric, 10) into pct from app_settings where key = 'commission_percent';
    net := round(o.price * (1 - coalesce(pct, 10) / 100), 2);
    update profiles set balance = balance + net where id = o.seller_id;
    insert into wallet_tx(user_id, amount, type, note) values (o.seller_id, net, 'sale', 'Sipariş #' || p_order || ' (komisyon %' || coalesce(pct, 10) || ')');
    insert into notifications(user_id, title, body, link) values (o.seller_id, 'Ödemeniz aktarıldı', o.title || ' — ' || net || ' ₺', '#/cuzdan');
  end if;
end $$;

-- ---------------------------------------------------------------- alıcı: sorun bildir
create or replace function public.report_delivery(p_order bigint, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare o orders; tid bigint;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.buyer_id is distinct from auth.uid() then raise exception 'Yetkisiz'; end if;
  if o.status in ('completed','refunded') then raise exception 'Tamamlanan siparişte sorun bildirmek için destek talebi açın'; end if;
  update orders set status = 'disputed' where id = p_order;
  update deliveries set status = 'review', error = left(p_note, 500) where order_id = p_order;
  insert into delivery_logs(order_id, user_id, action, note) values (p_order, auth.uid(), 'reported', left(p_note, 500));
  insert into tickets(user_id, order_id, subject) values (auth.uid(), p_order, 'Teslimat sorunu – Sipariş #' || p_order) returning id into tid;
  insert into ticket_messages(ticket_id, sender_id, body) values (tid, auth.uid(), coalesce(nullif(btrim(p_note), ''), 'Teslimatta sorun var.'));
  insert into notifications(for_admin, title, body, link) values (true, 'Teslimat itirazı #' || p_order, left(p_note, 200), '#/teslimat');
  return tid;
end $$;

-- ---------------------------------------------------------------- admin: özet
create or replace function public.auto_delivery_stats() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  return json_build_object(
    'auto_listings', (select count(*) from listings where delivery_type = 'auto'),
    'stock_ready',   (select count(*) from listing_stock where status = 'available'),
    'completed',     (select count(*) from deliveries where status = 'confirmed'),
    'failed',        (select count(*) from deliveries where status in ('failed','review')),
    'waiting',       (select count(*) from deliveries where status in ('ready','viewed'))
  );
end $$;

grant execute on function public.add_stock(bigint, text[]), public.revoke_stock(bigint), public.list_stock(bigint),
  public.buy_listing(bigint, text), public.reveal_delivery(bigint), public.confirm_delivery(bigint),
  public.report_delivery(bigint, text), public.auto_delivery_stats() to authenticated;
--
