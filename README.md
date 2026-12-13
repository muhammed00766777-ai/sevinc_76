# Sevinç Kebap Salonu – Online Sipariş

Statik site (HTML/JS) + Supabase veritabanı. GitHub → Render Static Site ile yayınlanır.

## Kurulum (sırayla)

1. **Supabase → SQL Editor → New query**: `supabase.sql` dosyasının tamamını yapıştır, **Run**.
   (Tablolar, güvenlik kuralları, ilk menü ve otomatik temizlik kurulur. Tekrar çalıştırmak güvenlidir.)
2. **Yönetici şifresi**: `admin-sifre.sql` içindeki şifreyi değiştirip Supabase SQL Editor'de çalıştır.
   Bu dosyayı şifre yazılı haliyle GitHub'a yükleme.
3. **config.js**: `SB_URL` (Project URL) ve `SB_KEY` (Publishable key) aynı Supabase projesine ait olmalı.
   Bu iki değer herkese açık olabilir; güvenlik veritabanındaki kurallarla sağlanır.
   `service_role` / `secret` anahtarını **asla** buraya yazma.
4. **GitHub**: bu klasörün içeriğini yeni bir repoya yükle.
5. **Render → New → Static Site**: repoyu seç, *Build Command* boş/`echo static`, *Publish Directory* `.`
   (`render.yaml` zaten bunu söyler).
6. Siteyi aç → "Yönetici girişi" → `admin-sifre.sql`'de yazdığın telefon + şifre.

## Tasarruf ve "kapanmama" düzeni

| Konu | Ne yapılıyor |
|---|---|
| Sepet | Sadece tarayıcıda durur, **veritabanına hiç yazılmaz**. Son değişiklikten **1 saat** sonra otomatik silinir. |
| Menü / ayarlar | Tarayıcıda 10 dk önbellekte; her yenilemede sunucuya gidilmez. Tek istekle gelir. |
| Canlı bağlantı | Yok (realtime kapalı). Yönetici paneli 60 sn'de bir çok küçük kontrol yapar. |
| Eski siparişler | Tamamlanan/reddedilen **30 gün**, hepsi en geç **60 gün** sonra silinir. |
| Eski üyeler | 180 gündür gelmeyen ve siparişi olmayan üyeler silinir. Ziyaret sayaçları 60 günde silinir. |
| Temizlik | Her gece 03:30 `pg_cron` ile; açılamazsa günde 1 kez site trafiğiyle çalışır. |
| Görseller | Menü fotoğrafları `img/` klasöründe (veritabanında değil). Yönetici yüklerse küçültülüp ~90 KB altında kaydedilir. |
| Supabase uyku | Ücretsiz proje 7 gün işlem görmezse durur. `.github/workflows/keepalive.yml` 3 günde bir ping atar. |
| Render | Static Site ücretsizdir ve **uyumaz / yeniden başlamaz**; veriler Supabase'de durur. |

## Güvenlik özeti

- Tablolara dışarıdan doğrudan erişim kapalı (RLS açık, policy yok). Herkese açık anahtar sadece SQL'deki fonksiyonları çağırabilir.
- Şifreler sunucuda bcrypt ile saklanır; 5 hatalı girişte 10 dk kilit (üye ve yönetici).
- Fiyat, indirim, kupon ve stok **sunucuda** hesaplanır; tarayıcıdan oynanamaz.
- Kupon kodları herkese gösterilmez, sunucuda doğrulanır.
- Kayıt/sipariş sınırları: IP başına saatte 5 kayıt, en fazla 5000 üye, aynı anda en fazla 3 bekleyen sipariş.
- Yönetici oturumu 12 saat geçerlidir.

## Eski sürümden farklar

- Ürün görüntülenme sayacı kaldırıldı (her tıklama veritabanına yazma demekti).
- IP adresi üçüncü taraf servisle değil, sunucu tarafında alınır.
- Yönetici şifresi artık sayfa kodunda görünmez.
