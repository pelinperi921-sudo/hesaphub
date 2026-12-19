-- Havale/EFT ile bakiye yükleme (Shopier bağlanana kadar ve sonrasında alternatif)
alter table public.topups add column if not exists method text not null default 'card',
  add column if not exists sender_name text, add column if not exists note text;
insert into public.app_settings values ('bank_name', ''), ('bank_holder', ''), ('bank_iban', '') on conflict (key) do nothing;

create or replace function public.on_topup_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.method = 'havale' then
    insert into notifications(for_admin, title, body, link)
      values (true, 'Havale bildirimi: ' || new.amount || ' ₺', coalesce(new.sender_name, '') || ' — onay bekliyor', '#/yuklemeler');
  end if;
  return new;
end $$;
drop trigger if exists trg_topup_insert on public.topups;
create trigger trg_topup_insert after insert on public.topups for each row execute function public.on_topup_insert();

create or replace function public.admin_approve_topup(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare t topups;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  select * into t from topups where id = p_id for update;
  if not found then raise exception 'Kayıt yok'; end if;
  if t.status <> 'pending' then raise exception 'Bu yükleme zaten işlenmiş'; end if;
  update topups set status = 'paid' where id = p_id;
  update profiles set balance = balance + t.amount where id = t.user_id;
  insert into wallet_tx(user_id, amount, type, note) values (t.user_id, t.amount, 'topup', 'Havale/EFT #' || p_id);
  insert into notifications(user_id, title, body, link) values (t.user_id, 'Bakiyeniz yüklendi', t.amount || ' ₺ hesabınıza eklendi', '#/cuzdan');
end $$;

create or replace function public.admin_reject_topup(p_id bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t topups;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  update topups set status = 'failed', note = p_note where id = p_id and status = 'pending' returning * into t;
  if found then
    insert into notifications(user_id, title, body, link) values (t.user_id, 'Havale bildirimi reddedildi', coalesce(p_note, 'Ödeme bulunamadı'), '#/cuzdan');
  end if;
end $$;
grant execute on function public.admin_approve_topup(bigint), public.admin_reject_topup(bigint, text) to authenticated;
