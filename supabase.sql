-- =====================================================================
-- Sevinç Kebap Salonu - Supabase kurulumu
-- Supabase > SQL Editor > New query > hepsini yapıştır > Run
-- Tekrar çalıştırmak güvenlidir (mevcut veriyi silmez).
-- =====================================================================
-- GÜVENLİK: Tablolara dışarıdan doğrudan erişim KAPALI (RLS açık, policy yok).
-- Herkese açık anahtar sadece aşağıdaki fonksiyonları çağırabilir; şifreler
-- sunucuda bcrypt ile saklanır, fiyatlar sunucuda hesaplanır.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- TABLOLAR ----------
create table if not exists products(
  id     text primary key,
  name   text not null,
  descr  text not null default '',
  cat    text not null,
  price  numeric(10,2) not null check (price >= 0),
  disc   numeric(10,2),
  img    text not null default '',
  stock  boolean not null default true,
  orders int not null default 0,
  sort   int not null default 0
);

create table if not exists settings(
  id           int primary key default 1 check (id = 1),
  phone        text not null default '05449751403',
  addr         text not null default '',
  hours        text not null default '',
  min_order    numeric not null default 0,
  coupons      jsonb not null default '[{"c":"HOSGELDIN","p":10}]',
  admin_tel    text,
  admin_hash   text,
  admin_tok    text,
  admin_tok_exp timestamptz,
  admin_fails  int not null default 0,
  admin_lock   timestamptz,
  last_cleanup timestamptz not null default now()
);

create table if not exists users(
  id        bigint generated always as identity primary key,
  tel       text unique not null,
  ad        text not null,
  soyad     text not null,
  dt        date,
  pw        text not null,
  tok       text,
  fails     int not null default 0,
  lock      timestamptz,
  ip        text,
  created   timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create sequence if not exists order_seq start 1001;

create table if not exists orders(
  id     text primary key,
  uid    bigint references users(id) on delete cascade,
  name   text,
  tel    text,
  items  jsonb not null,
  tot    numeric not null,
  ds     numeric not null default 0,
  cp     text not null default '',
  addr   text not null,
  note   text not null default '',
  pay    text not null,
  st     text not null default 'Bekliyor'
         check (st in ('Bekliyor','Onaylandı','Yolda','Teslim edildi','Reddedildi')),
  reason text not null default '',
  ip     text,
  t      timestamptz not null default now()
);
create index if not exists orders_t_idx   on orders(t);
create index if not exists orders_uid_idx on orders(uid);

create table if not exists stats(
  day date primary key,
  n   int not null default 0
);

insert into settings(id) values (1) on conflict do nothing;

-- Eski "docs" tablosu (Dark TOBB) varsa karışmasın diye dokunmuyoruz.

alter table products enable row level security;
alter table settings enable row level security;
alter table users    enable row level security;
alter table orders   enable row level security;
alter table stats    enable row level security;

-- ---------- İLK MENÜ ----------
insert into products(id,name,descr,cat,price,img,sort) values
 ('cy','Tavuk Ciğer Yarım Ekmek','Izgara tavuk ciğer, domates, soğan ve marul ile yarım ekmek arası.','Tavuk Ciğer',90,'img/cy.jpg',0),
 ('ct','Tavuk Ciğer Tam Ekmek','Bol ciğerli, maydanozlu tam ekmek sandviç.','Tavuk Ciğer',140,'img/ct.jpg',1),
 ('ty','Tavuk Döner Yarım Ekmek','İnce dilimlenmiş tavuk döner, yarım ekmekte.','Tavuk Döner',80,'img/ty.jpg',2),
 ('tt','Tavuk Döner Tam Ekmek','Doyurucu tavuk döner, tam ekmek arası.','Tavuk Döner',130,'img/tt.jpg',3),
 ('dd','Döner Dürüm','Lavaşa sarılı döner, domates, soğan ve marul.','Dürüm',120,'img/dd.jpg',4),
 ('cd','Ciğer Dürüm','Izgara tavuk ciğer, lavaş içinde.','Dürüm',120,'img/cd.jpg',5),
 ('pl','Pilav Üstü Tavuk Döner','Şehriyeli pilav üzerinde tavuk döner, yanında salata.','Pilav Üstü',150,'img/pl.jpg',6),
 ('ay','Ayran','Soğuk ayran.','İçecek',15,'img/ay.jpg',7),
 ('po','Portakallı Gazoz 330 ml','Kutu portakallı gazoz.','İçecek',30,'img/po.jpg',8),
 ('co','Cola 330 ml','Kutu cola.','İçecek',30,'img/co.jpg',9),
 ('li','Lipton Şeftali Ice Tea 1 L','Şeftali aromalı soğuk çay.','İçecek',60,'img/li.jpg',10),
 ('sa','Şalgam 1 L','Acılı, şekersiz şalgam suyu.','İçecek',40,'img/sa.jpg',11)
on conflict (id) do nothing;

-- ---------- İÇ YARDIMCILAR (dışarıdan çağrılamaz) ----------
create or replace function _ip() returns text
language sql stable set search_path = public as $$
  select coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for',''), ',', 1), '')
$$;

create or replace function _user(p_tel text, p_tok text) returns users
language plpgsql security definer set search_path = public, extensions as $$
declare u users;
begin
  select * into u from users where tel = p_tel and tok is not null and tok = p_tok;
  if not found then raise exception 'OTURUM'; end if;
  update users set last_seen = now() where id = u.id and last_seen < now() - interval '1 hour';
  return u;
end $$;

create or replace function _admin(p_tok text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_tok is null or not exists (
    select 1 from settings where id = 1 and admin_tok = p_tok and admin_tok_exp > now()
  ) then raise exception 'OTURUM'; end if;
end $$;

-- Eski kayıtları siler: veritabanı şişmesin.
--  * teslim edilen / reddedilen siparişler 30 gün sonra
--  * tüm siparişler 60 gün sonra
--  * 180 gündür gelmeyen, siparişi olmayan üyeler
--  * 60 günden eski ziyaret sayaçları
create or replace function cleanup_old() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from orders
   where (st in ('Teslim edildi','Reddedildi') and t < now() - interval '30 days')
      or t < now() - interval '60 days';
  delete from users u
   where u.last_seen < now() - interval '180 days'
     and not exists (select 1 from orders o where o.uid = u.id);
  update users set tok = null where last_seen < now() - interval '30 days';
  delete from stats where day < current_date - 60;
  update settings set last_cleanup = now() where id = 1;
end $$;

create or replace function _maybe_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from settings where id = 1 and last_cleanup < now() - interval '1 day') then
    perform cleanup_old();
  end if;
end $$;

-- ---------- HERKESE AÇIK ----------
create or replace function get_public() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'products', coalesce((select jsonb_agg(jsonb_build_object(
        'id',id,'name',name,'desc',descr,'cat',cat,'price',price,'disc',disc,'img',img,'stock',stock
      ) order by sort, id) from products), '[]'::jsonb),
    'cfg', (select jsonb_build_object('phone',phone,'addr',addr,'hours',hours,'min',min_order)
              from settings where id = 1)
  )
$$;

create or replace function hit() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into stats(day, n) values (current_date, 1)
  on conflict (day) do update set n = stats.n + 1;
  perform _maybe_cleanup();
end $$;

create or replace function coupon(p_code text) returns int
language sql stable security definer set search_path = public as $$
  select (c->>'p')::int
    from settings s, jsonb_array_elements(s.coupons) c
   where s.id = 1 and upper(c->>'c') = upper(trim(p_code))
   limit 1
$$;

-- ---------- ÜYELİK ----------
create or replace function register(p_ad text, p_soyad text, p_dt date, p_tel text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t text := regexp_replace(coalesce(p_tel,''), '\D', '', 'g'); tk text := gen_random_uuid()::text; v_ip text := _ip();
begin
  if t !~ '^05\d{9}$' then raise exception 'Telefon numarası 05xxxxxxxxx biçiminde olmalı'; end if;
  if length(coalesce(p_pw,'')) < 4 or length(p_pw) > 100 then raise exception 'Şifre en az 4 karakter olmalı'; end if;
  if length(trim(coalesce(p_ad,''))) = 0 or length(p_ad) > 40 or length(trim(coalesce(p_soyad,''))) = 0 or length(p_soyad) > 40 then
    raise exception 'Ad ve soyad gerekli'; end if;
  if (select count(*) from users) >= 5000 then raise exception 'Kayıt şu an kapalı, lütfen telefonla sipariş ver'; end if;
  if v_ip <> '' and (select count(*) from users where users.ip = v_ip and created > now() - interval '1 hour') >= 5 then
    raise exception 'Çok fazla kayıt denemesi, biraz sonra tekrar dene'; end if;
  if exists (select 1 from users where tel = t) then raise exception 'Bu numara zaten kayıtlı. Giriş yap.'; end if;
  insert into users(tel, ad, soyad, dt, pw, tok, ip)
  values (t, trim(p_ad), trim(p_soyad), p_dt, extensions.crypt(p_pw, extensions.gen_salt('bf')), tk, v_ip);
  return jsonb_build_object('tel', t, 'tok', tk, 'ad', trim(p_ad), 'soyad', trim(p_soyad));
end $$;

-- Hatalı girişte hata değil {error} döner (sayaç geri alınmasın diye).
create or replace function login(p_tel text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t text := regexp_replace(coalesce(p_tel,''), '\D', '', 'g'); u users;
begin
  if length(t) >= 10 then t := '0' || right(t, 10); end if;
  select * into u from users where tel = t;
  if not found then return jsonb_build_object('error', 'Telefon veya şifre hatalı'); end if;
  if u.lock is not null and u.lock > now() then
    return jsonb_build_object('error', 'Çok fazla hatalı deneme. 10 dakika sonra tekrar dene.'); end if;
  if extensions.crypt(coalesce(p_pw,''), u.pw) <> u.pw then
    update users set lock  = case when fails + 1 >= 5 then now() + interval '10 minutes' else null end,
                     fails = case when fails + 1 >= 5 then 0 else fails + 1 end
     where id = u.id;
    return jsonb_build_object('error', 'Telefon veya şifre hatalı');
  end if;
  update users set fails = 0, lock = null, last_seen = now(), ip = _ip(),
                   tok = coalesce(tok, gen_random_uuid()::text)
   where id = u.id returning * into u;
  return jsonb_build_object('tel', u.tel, 'tok', u.tok, 'ad', u.ad, 'soyad', u.soyad);
end $$;

create or replace function place_order(p_tel text, p_tok text, p_items jsonb, p_coupon text,
                                       p_addr text, p_note text, p_pay text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u users; it jsonb; pr products; q int; unit numeric; sub numeric := 0; lines jsonb := '[]'::jsonb;
        pct int := 0; ds numeric := 0; mn numeric; oid text; cp text := '';
begin
  u := _user(p_tel, p_tok);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Sepet boş veya çok büyük'; end if;
  if p_pay not in ('Kapıda nakit','Kapıda kart') then raise exception 'Geçersiz ödeme türü'; end if;
  if length(trim(coalesce(p_addr,''))) < 5 or length(p_addr) > 300 then raise exception 'Adres gerekli'; end if;
  if (select count(*) from orders where uid = u.id and st = 'Bekliyor') >= 3 then
    raise exception 'Bekleyen 3 siparişin var. Onaylanınca yenisini verebilirsin.'; end if;
  for it in select value from jsonb_array_elements(p_items) loop
    q := least(greatest(coalesce((it->>'q')::int, 0), 0), 20);
    select * into pr from products where id = it->>'id';
    if q < 1 or not found then raise exception 'Sepetteki bir ürün artık yok, sayfayı yenile'; end if;
    if not pr.stock then raise exception 'Stokta yok: %', pr.name; end if;
    unit := case when pr.disc is not null and pr.disc < pr.price then pr.disc else pr.price end;
    sub := sub + unit * q;
    lines := lines || jsonb_build_object('n', pr.name, 'p', unit, 'q', q);
    update products set orders = orders + 1 where id = pr.id;
  end loop;
  select min_order into mn from settings where id = 1;
  if sub < mn then raise exception 'En az % ₺ tutarında sipariş verilebilir', mn; end if;
  if coalesce(trim(p_coupon),'') <> '' then
    pct := coalesce(coupon(p_coupon), 0);
    if pct = 0 then raise exception 'Geçersiz kupon kodu'; end if;
    cp := upper(trim(p_coupon));
  end if;
  ds := round(sub * pct / 100.0);
  oid := 'S' || nextval('order_seq');
  insert into orders(id, uid, name, tel, items, tot, ds, cp, addr, note, pay, ip)
  values (oid, u.id, u.ad || ' ' || u.soyad, u.tel, lines, sub - ds, ds, cp,
          trim(p_addr), left(coalesce(p_note,''), 200), p_pay, _ip());
  perform _maybe_cleanup();
  return jsonb_build_object('id', oid, 'tot', sub - ds);
end $$;

create or replace function my_orders(p_tel text, p_tok text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u users;
begin
  select * into u from users where tel = p_tel and tok is not null and tok = p_tok;
  if not found then raise exception 'OTURUM'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'it',items,'tot',tot,'s',st,'r',reason,
            't',(extract(epoch from t)*1000)::bigint) order by t desc)
          from (select * from orders where uid = u.id order by t desc limit 30) x), '[]'::jsonb);
end $$;

-- ---------- YÖNETİCİ ----------
create or replace function admin_login(p_tel text, p_pass text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s settings; tk text := gen_random_uuid()::text;
        t text := right(regexp_replace(coalesce(p_tel,''), '\D', '', 'g'), 10);
begin
  select * into s from settings where id = 1;
  if s.admin_hash is null then
    return jsonb_build_object('error', 'Yönetici şifresi henüz belirlenmedi (README adım 3).'); end if;
  if s.admin_lock is not null and s.admin_lock > now() then
    return jsonb_build_object('error', 'Çok fazla hatalı deneme. 10 dakika sonra tekrar dene.'); end if;
  if t <> right(regexp_replace(coalesce(s.admin_tel,''), '\D', '', 'g'), 10)
     or extensions.crypt(coalesce(p_pass,''), s.admin_hash) <> s.admin_hash then
    update settings set admin_fails = case when admin_fails + 1 >= 5 then 0 else admin_fails + 1 end,
                        admin_lock  = case when admin_fails + 1 >= 5 then now() + interval '10 minutes' else null end
     where id = 1;
    return jsonb_build_object('error', 'Numara veya şifre hatalı.');
  end if;
  update settings set admin_fails = 0, admin_lock = null, admin_tok = tk,
                      admin_tok_exp = now() + interval '12 hours' where id = 1;
  perform _maybe_cleanup();
  return jsonb_build_object('tok', tk);
end $$;

create or replace function admin_ping(p_tok text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _admin(p_tok);
  return jsonb_build_object('p', (select count(*) from orders where st = 'Bekliyor'),
                            'n', (select count(*) from orders));
end $$;

create or replace function admin_get(p_tok text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _admin(p_tok);
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id',id,'n',name,'tel',tel,'it',items,'tot',tot,'ds',ds,'cp',cp,'a',addr,'no',note,'pay',pay,
        's',st,'r',reason,'ip',ip,'t',(extract(epoch from t)*1000)::bigint) order by t desc)
      from (select * from orders order by t desc limit 150) o), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object(
        'ad',ad,'soyad',soyad,'tel',tel,'dt',dt,'ip',ip,'kt',(extract(epoch from created)*1000)::bigint,
        'n',(select count(*) from orders where uid = u.id)) order by created desc)
      from (select * from users order by created desc limit 200) u), '[]'::jsonb),
    'st', jsonb_build_object(
      'views', coalesce((select sum(n) from stats), 0),
      'today', coalesce((select n from stats where day = current_date), 0),
      'days', (select jsonb_agg(jsonb_build_array(to_char(d, 'MM-DD'), coalesce(s.n, 0)) order by d)
                 from generate_series(current_date - 6, current_date, interval '1 day') g(d)
                 left join stats s on s.day = g.d::date),
      'users', (select count(*) from users),
      'orders', (select count(*) from orders),
      'pending', (select count(*) from orders where st = 'Bekliyor'),
      'ok', (select count(*) from orders where st in ('Onaylandı','Yolda','Teslim edildi')),
      'rej', (select count(*) from orders where st = 'Reddedildi'),
      'rev', coalesce((select sum(tot) from orders where st in ('Onaylandı','Yolda','Teslim edildi')), 0),
      'out', (select count(*) from products where not stock),
      'top', coalesce((select jsonb_agg(jsonb_build_object('n',name,'o',orders))
                         from (select name, orders from products order by orders desc limit 5) t), '[]'::jsonb)),
    'cfg', (select jsonb_build_object('phone',phone,'at',admin_tel,'addr',addr,'hours',hours,'min',min_order,'cps',coupons)
              from settings where id = 1)
  );
end $$;

create or replace function admin_set_status(p_tok text, p_id text, p_status text, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_tok);
  if p_status not in ('Bekliyor','Onaylandı','Yolda','Teslim edildi','Reddedildi') then
    raise exception 'Geçersiz durum'; end if;
  update orders set st = p_status, reason = left(coalesce(p_reason,''), 200) where id = p_id;
end $$;

-- Sadece gönderilen alanlar güncellenir. id yoksa yeni ürün eklenir.
create or replace function admin_product(p_tok text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := nullif(p->>'id',''); np numeric;
begin
  perform _admin(p_tok);
  if p ? 'img' and length(coalesce(p->>'img','')) > 120000 then raise exception 'Görsel çok büyük'; end if;
  if pid is null then
    if coalesce(trim(p->>'name'),'') = '' or coalesce(trim(p->>'cat'),'') = '' or (p->>'price') is null then
      raise exception 'Başlık, kategori ve fiyat gerekli'; end if;
    if (select count(*) from products) >= 150 then raise exception 'En fazla 150 ürün eklenebilir'; end if;
    insert into products(id, name, descr, cat, price, img, sort)
    values ('p' || (extract(epoch from clock_timestamp()) * 1000)::bigint,
            left(trim(p->>'name'), 80), left(coalesce(p->>'desc',''), 300), left(trim(p->>'cat'), 40),
            (p->>'price')::numeric, coalesce(p->>'img',''),
            coalesce((select max(sort) + 1 from products), 0));
  else
    update products set
      name  = case when p ? 'name'  then left(trim(p->>'name'), 80) else name end,
      descr = case when p ? 'desc'  then left(coalesce(p->>'desc',''), 300) else descr end,
      cat   = case when p ? 'cat'   then left(trim(p->>'cat'), 40) else cat end,
      price = case when p ? 'price' then (p->>'price')::numeric else price end,
      img   = case when p ? 'img'   then coalesce(p->>'img','') else img end,
      stock = case when p ? 'stock' then (p->>'stock')::boolean else stock end,
      disc  = case when p ? 'disc'  then nullif(p->>'disc','')::numeric else disc end
    where id = pid;
    update products set disc = null where id = pid and disc is not null and disc >= price;
  end if;
end $$;

create or replace function admin_product_delete(p_tok text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_tok);
  delete from products where id = p_id;
end $$;

create or replace function admin_settings(p_tok text, s jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare c jsonb;
begin
  perform _admin(p_tok);
  if s ? 'cps' then
    if jsonb_typeof(s->'cps') <> 'array' or jsonb_array_length(s->'cps') > 20 then
      raise exception 'En fazla 20 kupon'; end if;
    for c in select value from jsonb_array_elements(s->'cps') loop
      if length(coalesce(c->>'c','')) not between 1 and 20 or coalesce((c->>'p')::int, 0) not between 1 and 90 then
        raise exception 'Kupon kodu veya oranı geçersiz'; end if;
    end loop;
  end if;
  update settings set
    phone     = case when s ? 'phone' then left(regexp_replace(s->>'phone','\D','','g'), 15) else phone end,
    addr      = case when s ? 'addr'  then left(coalesce(s->>'addr',''), 200) else addr end,
    hours     = case when s ? 'hours' then left(coalesce(s->>'hours',''), 60) else hours end,
    min_order = case when s ? 'min'   then greatest(coalesce((s->>'min')::numeric, 0), 0) else min_order end,
    coupons   = case when s ? 'cps'   then s->'cps' else coupons end,
    admin_tel = case when s ? 'at'    then left(regexp_replace(s->>'at','\D','','g'), 15) else admin_tel end
  where id = 1;
  if coalesce(s->>'pw','') <> '' then
    if length(s->>'pw') < 8 then raise exception 'Yönetici şifresi en az 8 karakter olmalı'; end if;
    update settings set admin_hash = extensions.crypt(s->>'pw', extensions.gen_salt('bf')) where id = 1;
  end if;
end $$;

-- ---------- ERİŞİM İZİNLERİ ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  get_public(), hit(), coupon(text),
  register(text,text,date,text,text), login(text,text),
  place_order(text,text,jsonb,text,text,text,text), my_orders(text,text),
  admin_login(text,text), admin_ping(text), admin_get(text),
  admin_set_status(text,text,text,text), admin_product(text,jsonb),
  admin_product_delete(text,text), admin_settings(text,jsonb)
to anon, authenticated;

-- ---------- OTOMATİK TEMİZLİK (her gece 03:30) ----------
-- pg_cron açılamazsa sorun yok: temizlik günde 1 kez site üzerinden de çalışır.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('sevinc-temizlik', '30 3 * * *', 'select public.cleanup_old()');
exception when others then
  raise notice 'pg_cron açılamadı; temizlik site trafiğiyle günde bir kez çalışacak.';
end $$;
