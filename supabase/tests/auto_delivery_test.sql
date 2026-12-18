\set ON_ERROR_STOP 0
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','admin@x','{"username":"adm"}'),
 ('00000000-0000-0000-0000-000000000005','s@x','{"username":"satici"}'),
 ('00000000-0000-0000-0000-0000000000b1','b1@x','{"username":"alici1"}'),
 ('00000000-0000-0000-0000-0000000000b2','b2@x','{"username":"alici2"}'),
 ('00000000-0000-0000-0000-0000000000b3','b3@x','{"username":"alici3"}');
update profiles set balance = 1000; update profiles set role='admin' where username='adm';
insert into listings(title,price,seller_id,status,delivery_type) values ('Oto PUBG',100,'00000000-0000-0000-0000-000000000005','active','auto');
select set_config('t.uid','00000000-0000-0000-0000-000000000005',false);
select add_stock((select id from listings where title='Oto PUBG'), array['user1 : pass1','user2 : pass2']) as eklendi;
select title,status,stock_count from listings where title='Oto PUBG';
select hint, status from list_stock((select id from listings where title='Oto PUBG'));
select encode(payload,'escape') like '%pass1%' as acik_metin_mi from listing_stock limit 1;
-- alıcı 1
select set_config('t.uid','00000000-0000-0000-0000-0000000000b1',false);
select buy_listing((select id from listings where title='Oto PUBG'),'k1') as o1;
select buy_listing((select id from listings where title='Oto PUBG'),'k1') as o1_tekrar;
select reveal_delivery((select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b1')) as goruntu;
-- alıcı 2
select set_config('t.uid','00000000-0000-0000-0000-0000000000b2',false);
select buy_listing((select id from listings where title='Oto PUBG'),'k2') as o2;
select reveal_delivery((select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b1')) as baskasinin;
select title,status,stock_count,auto_paused from listings where title='Oto PUBG';
-- alıcı 3: stok bitti
select set_config('t.uid','00000000-0000-0000-0000-0000000000b3',false);
select buy_listing((select id from listings where title='Oto PUBG'),'k3') as o3;
-- alıcı 1 onay
select set_config('t.uid','00000000-0000-0000-0000-0000000000b1',false);
select confirm_delivery((select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b1'));
select username, balance from profiles order by username;
-- alıcı 2 sorun bildir
select set_config('t.uid','00000000-0000-0000-0000-0000000000b2',false);
select report_delivery((select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b2'),'giriş yapılamıyor') as ticket;
select o.id,o.status,d.status as teslimat from orders o join deliveries d on d.order_id=o.id order by o.id;
-- süre dolumu
update deliveries set expires_at = now() - interval '1 hour', status='viewed' where order_id=(select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b2');
select reveal_delivery((select max(id) from orders where buyer_id='00000000-0000-0000-0000-0000000000b2'));
-- yeni stok -> tekrar aktif
select set_config('t.uid','00000000-0000-0000-0000-000000000005',false);
select add_stock((select id from listings where title='Oto PUBG'), array['user3 : pass3']);
select status,stock_count,auto_paused from listings where title='Oto PUBG';
-- başkası stok ekleyemez
select set_config('t.uid','00000000-0000-0000-0000-0000000000b3',false);
select add_stock((select id from listings where title='Oto PUBG'), array['hack']);
select list_stock((select id from listings where title='Oto PUBG'));
-- manuel ilan hala çalışıyor
insert into listings(title,price,status) values ('Manuel',50,'active');
select buy_listing((select id from listings where title='Manuel')) as manuel_siparis;
select status from listings where title='Manuel';
select action, count(*) from delivery_logs group by action order by 1;
