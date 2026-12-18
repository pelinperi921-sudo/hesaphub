-- HesapHub veritabanı şeması (Supabase SQL Editor'de bir kez çalıştırın)

-- ============ PROFİLLER ============
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique,
  full_name text,
  avatar_url text,
  balance numeric(12,2) not null default 0 check (balance >= 0),
  role text not null default 'user' check (role in ('user','admin')),
  premium boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare uname text;
begin
  uname := coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1));
  if exists(select 1 from profiles where username = uname) then
    uname := uname || '_' || substr(new.id::text,1,4);
  end if;
  insert into profiles(id, username, full_name, avatar_url)
  values (new.id, uname,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', uname),
          new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Kullanıcı adıyla giriş için: kullanıcı adından e-posta bulur
create or replace function public.email_for_username(uname text) returns text
language sql stable security definer set search_path = public as $$
  select u.email from auth.users u join profiles p on p.id = u.id where lower(p.username) = lower(uname) limit 1;
$$;

-- ============ OYUNLAR / KATEGORİLER ============
create table if not exists public.games (
  id bigint generated always as identity primary key,
  name text not null,
  slug text unique not null,
  category text not null default 'oyun' check (category in ('oyun','sosyal','eposta','yayin','premium','diger')),
  icon text,
  keywords text[] not null default '{}',   -- botların ilan başlığında arayacağı kelimeler
  active boolean not null default true,
  sort int not null default 0
);

-- ============ BOT KAYNAKLARI (SİTELER) ============
create table if not exists public.sources (
  id bigint generated always as identity primary key,
  name text not null,
  base_url text not null,
  list_urls text[] not null default '{}',  -- taranacak liste sayfaları
  selectors jsonb not null default '{}',   -- CSS seçicileri (admin panelden düzenlenir)
  max_pages int not null default 3,
  active boolean not null default true,
  last_run timestamptz,
  last_status text,
  last_count int
);

-- ============ İLANLAR ============
create table if not exists public.listings (
  id bigint generated always as identity primary key,
  game_id bigint references games on delete set null,
  title text not null,
  description text,
  price numeric(12,2) not null check (price >= 0),
  images text[] not null default '{}' check (coalesce(array_length(images,1),0) <= 5),
  tags text[] not null default '{}',
  seller_id uuid references profiles on delete set null,
  source_id bigint references sources on delete set null,
  source_url text unique,
  status text not null default 'active' check (status in ('active','sold','hidden','pending')),
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists listings_game_idx on listings(game_id, status);
create index if not exists listings_title_idx on listings using gin (to_tsvector('simple', title));

-- ============ SİPARİŞLER / CÜZDAN ============
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  listing_id bigint references listings on delete set null,
  buyer_id uuid not null references profiles on delete cascade,
  seller_id uuid references profiles on delete set null,
  title text not null,
  price numeric(12,2) not null,
  status text not null default 'paid' check (status in ('paid','delivered','completed','disputed','refunded')),
  delivery_info text,          -- admin/satıcı hesap bilgisini buraya yazar
  created_at timestamptz not null default now()
);

create table if not exists public.wallet_tx (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  amount numeric(12,2) not null,
  type text not null check (type in ('topup','purchase','refund','sale','adjust','withdraw')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.topups (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  provider_ref text,
  created_at timestamptz not null default now()
);

-- ============ DESTEK / BİLDİRİM / FAVORİ ============
create table if not exists public.tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  order_id bigint references orders on delete set null,
  subject text not null,
  status text not null default 'open' check (status in ('open','answered','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references tickets on delete cascade,
  sender_id uuid references profiles on delete set null,
  is_staff boolean not null default false,
  body text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid references profiles on delete cascade,   -- null = tüm adminler
  for_admin boolean not null default false,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.favorites (
  user_id uuid references profiles on delete cascade,
  listing_id bigint references listings on delete cascade,
  primary key (user_id, listing_id)
);

-- ============ İŞLEMLER (güvenli fonksiyonlar) ============
create or replace function public.buy_listing(p_listing bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare l listings; bal numeric; oid bigint;
begin
  if auth.uid() is null then raise exception 'Giriş yapmalısınız'; end if;
  select * into l from listings where id = p_listing and status = 'active' for update;
  if not found then raise exception 'İlan satışta değil'; end if;
  if l.seller_id = auth.uid() then raise exception 'Kendi ilanınızı alamazsınız'; end if;
  select balance into bal from profiles where id = auth.uid() for update;
  if bal < l.price then raise exception 'Yetersiz bakiye'; end if;

  update profiles set balance = balance - l.price where id = auth.uid();
  insert into wallet_tx(user_id, amount, type, note) values (auth.uid(), -l.price, 'purchase', 'İlan #' || l.id);
  update listings set status = 'sold', updated_at = now() where id = l.id;
  insert into orders(listing_id, buyer_id, seller_id, title, price)
    values (l.id, auth.uid(), l.seller_id, l.title, l.price) returning id into oid;

  insert into notifications(user_id, title, body, link)
    values (auth.uid(), 'Siparişiniz alındı', l.title || ' — teslimat hazırlanıyor.', '#/siparisler');
  insert into notifications(for_admin, title, body, link)
    values (true, 'Yeni satış #' || oid, l.title || ' — ' || l.price || ' ₺', '#/siparisler');
  if l.seller_id is not null then
    insert into notifications(user_id, title, body, link)
      values (l.seller_id, 'İlanınız satıldı', l.title, '#/ilanlarim');
  end if;
  return oid;
end $$;

-- Admin: bakiye ekle/çıkar
create or replace function public.admin_adjust_balance(p_user uuid, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  update profiles set balance = balance + p_amount where id = p_user;
  insert into wallet_tx(user_id, amount, type, note) values (p_user, p_amount, 'adjust', p_note);
  insert into notifications(user_id, title, body, link)
    values (p_user, 'Bakiye güncellendi', p_amount || ' ₺ — ' || coalesce(p_note,''), '#/cuzdan');
end $$;

-- Admin: siparişi teslim et (hesap bilgisi ile)
create or replace function public.admin_deliver_order(p_order bigint, p_info text)
returns void language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  update orders set status = 'delivered', delivery_info = p_info where id = p_order returning * into o;
  insert into notifications(user_id, title, body, link)
    values (o.buyer_id, 'Siparişiniz teslim edildi', o.title, '#/siparisler');
end $$;

-- Admin: iade
create or replace function public.admin_refund_order(p_order bigint)
returns void language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into o from orders where id = p_order for update;
  if o.status = 'refunded' then return; end if;
  update orders set status = 'refunded' where id = p_order;
  update profiles set balance = balance + o.price where id = o.buyer_id;
  insert into wallet_tx(user_id, amount, type, note) values (o.buyer_id, o.price, 'refund', 'Sipariş #' || o.id);
  insert into notifications(user_id, title, body, link)
    values (o.buyer_id, 'İade yapıldı', o.price || ' ₺ bakiyenize eklendi', '#/cuzdan');
end $$;

-- Destek mesajı gelince bildirim
create or replace function public.on_ticket_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare t tickets;
begin
  select * into t from tickets where id = new.ticket_id;
  if new.is_staff then
    update tickets set status = 'answered', updated_at = now() where id = t.id;
    insert into notifications(user_id, title, body, link)
      values (t.user_id, 'Destek yanıtı', t.subject, '#/destek/' || t.id);
  else
    update tickets set status = 'open', updated_at = now() where id = t.id;
    insert into notifications(for_admin, title, body, link)
      values (true, 'Destek talebi #' || t.id, t.subject, '#/destek/' || t.id);
  end if;
  return new;
end $$;
drop trigger if exists ticket_msg_notify on ticket_messages;
create trigger ticket_msg_notify after insert on ticket_messages
  for each row execute function public.on_ticket_message();

-- ============ GÜVENLİK (RLS) ============
alter table profiles enable row level security;
alter table games enable row level security;
alter table sources enable row level security;
alter table listings enable row level security;
alter table orders enable row level security;
alter table wallet_tx enable row level security;
alter table topups enable row level security;
alter table tickets enable row level security;
alter table ticket_messages enable row level security;
alter table notifications enable row level security;
alter table favorites enable row level security;

create policy "profil oku" on profiles for select using (true);
create policy "profil düzenle" on profiles for update using (id = auth.uid() or is_admin())
  with check (is_admin() or (id = auth.uid()
    and balance = (select balance from profiles where id = auth.uid())
    and role = (select role from profiles where id = auth.uid())
    and premium = (select premium from profiles where id = auth.uid())));

create policy "oyun oku" on games for select using (true);
create policy "oyun admin" on games for all using (is_admin()) with check (is_admin());
create policy "kaynak admin" on sources for all using (is_admin()) with check (is_admin());

create policy "ilan oku" on listings for select using (status in ('active','sold') or seller_id = auth.uid() or is_admin());
create policy "ilan ekle" on listings for insert with check (seller_id = auth.uid() and status = 'pending' and source_id is null);
create policy "ilan düzenle" on listings for update using ((seller_id = auth.uid() and status in ('pending','active')) or is_admin());
create policy "ilan sil" on listings for delete using (seller_id = auth.uid() or is_admin());

create policy "sipariş oku" on orders for select using (buyer_id = auth.uid() or seller_id = auth.uid() or is_admin());
create policy "sipariş admin" on orders for update using (is_admin());
create policy "cüzdan oku" on wallet_tx for select using (user_id = auth.uid() or is_admin());
create policy "yükleme oku" on topups for select using (user_id = auth.uid() or is_admin());
create policy "yükleme ekle" on topups for insert with check (user_id = auth.uid() and status = 'pending');
create policy "yükleme admin" on topups for update using (is_admin());

create policy "destek oku" on tickets for select using (user_id = auth.uid() or is_admin());
create policy "destek aç" on tickets for insert with check (user_id = auth.uid());
create policy "destek güncelle" on tickets for update using (user_id = auth.uid() or is_admin());
create policy "mesaj oku" on ticket_messages for select
  using (is_admin() or exists(select 1 from tickets t where t.id = ticket_id and t.user_id = auth.uid()));
create policy "mesaj yaz" on ticket_messages for insert with check (
  sender_id = auth.uid() and (
    (is_staff and is_admin()) or
    (not is_staff and exists(select 1 from tickets t where t.id = ticket_id and t.user_id = auth.uid()))));

create policy "bildirim oku" on notifications for select using (user_id = auth.uid() or (for_admin and is_admin()));
create policy "bildirim okundu" on notifications for update using (user_id = auth.uid() or (for_admin and is_admin()));
create policy "favori" on favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Canlı bildirimler için
alter publication supabase_realtime add table notifications;
alter publication supabase_realtime add table ticket_messages;

-- ============ RESİM DEPOSU (en fazla 5 resim, 5 MB) ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "resim oku" on storage.objects for select using (bucket_id = 'listing-images');
create policy "resim yükle" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "resim sil" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));

-- ============ BAŞLANGIÇ VERİSİ ============
insert into games(name, slug, category, icon, keywords, sort) values
 ('PUBG Mobile','pubg-mobile','oyun','🎯', array['pubg'], 1),
 ('Call of Duty Mobile','cod-mobile','oyun','🔫', array['cod mobile','call of duty','codm'], 2),
 ('Valorant','valorant','oyun','⚡', array['valorant'], 3),
 ('Instagram','instagram','sosyal','📸', array['instagram'], 10)
on conflict (slug) do nothing;

insert into sources(name, base_url, list_urls, selectors, max_pages) values
 ('Kabasakal Online','https://kabasakalonline.com',
  array['https://kabasakalonline.com/tr/marketplace?page={page}'],
  '{"item":"a[href*=\"/tr/ilan/\"]","title":"h3","price":"strong","image":"img",
    "detail_description":".listing-description, .description, [class*=description]",
    "detail_images":"img[src*=\"ilan\"], .gallery img, [class*=gallery] img"}'::jsonb, 5),
 ('ItemSatış','https://www.itemsatis.com',
  array['https://www.itemsatis.com/kategoriler/pubg-mobile.html',
        'https://www.itemsatis.com/kategoriler/valorant.html'],
  '{"item":"a[href*=\"/ilan/\"], a[href$=\".html\"][class*=card]","title":"h3, h2, [class*=title]","price":"[class*=price], strong","image":"img",
    "detail_description":"[class*=description], [class*=aciklama]",
    "detail_images":"[class*=gallery] img, [class*=slider] img"}'::jsonb, 3);
