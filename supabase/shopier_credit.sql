-- Shopier ödemesi onaylanınca bakiyeyi tek seferde ve güvenli şekilde yükler (yalnızca sunucu fonksiyonu çağırabilir)
create or replace function public.credit_topup(p_id bigint, p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
declare t topups;
begin
  update topups set status = 'paid', provider_ref = p_ref where id = p_id and status = 'pending' returning * into t;
  if not found then return false; end if;
  update profiles set balance = balance + t.amount where id = t.user_id;
  insert into wallet_tx(user_id, amount, type, note) values (t.user_id, t.amount, 'topup', 'Shopier ' || coalesce(p_ref, ''));
  insert into notifications(user_id, title, body, link) values (t.user_id, 'Bakiyeniz yüklendi', t.amount || ' ₺ hesabınıza eklendi', '#/cuzdan');
  return true;
end $$;
revoke all on function public.credit_topup(bigint, text) from public, anon, authenticated;
grant execute on function public.credit_topup(bigint, text) to service_role;
