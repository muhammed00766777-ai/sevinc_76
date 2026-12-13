-- Sevinç Kebap Salonu — Supabase şeması
-- Bunu Supabase panelinde: SQL Editor > New query içine yapıştırıp çalıştırın.

create table if not exists kv_store (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

alter table kv_store enable row level security;

-- Site herkese açık olacağı için (publishable/anon anahtar tarayıcıda),
-- okuma ve yazmaya izin veriyoruz. Satır SİLME izni YOK: site hiçbir zaman
-- satır silmiyor, sadece günceliyor (upsert), bu yüzden veri yanlışlıkla
-- toptan silinemez.
create policy "herkes okuyabilir"
  on kv_store for select
  using (true);

create policy "herkes ekleyebilir"
  on kv_store for insert
  with check (true);

create policy "herkes güncelleyebilir"
  on kv_store for update
  using (true)
  with check (true);

-- Not: Bu tablo 5 satırdan ibarettir (ürünler, siparişler, üyeler, ayarlar,
-- istatistikler) — her biri tek bir JSON belgesi olarak tutulur. Veritabanı
-- "dolmaz": sepet bilgisi hiç buraya yazılmaz (tarayıcıda kalır ve 1 saat
-- hareketsizlikte kendiliğinden temizlenir), ürün/sipariş/üye kayıtları ise
-- normal bir işletmenin biriktirdiği gerçek veridir ve küçük kalır
-- (binlerce sipariş bile birkaç MB'ı geçmez).
