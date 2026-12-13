# Sevinç Kebap Salonu — Online Sipariş Sitesi

Bu klasördeki `index.html`, verdiğin siteyi Supabase'i gerçek (paylaşılan)
veritabanı olarak kullanacak şekilde düzenlenmiş halidir. Site tamamen
statik bir dosyadır; sunucu koduna ihtiyaç yoktur.

## Neden veri silinmiyor / site "sıfırlanmıyor"

- Render'da **Static Site** (Web Service değil) olarak yayınlandığında site
  hiç "uykuya" girmez; her istek anında CDN'den sunulur. Bu, ücretsiz Web
  Service'lerin 15 dakika hareketsizlikten sonra uykuya geçip ilk istekte
  yeniden başlama (ve bellekteki veriyi kaybetme) sorununu baştan ortadan
  kaldırır — çünkü bu modda hiç sunucu süreci (process) yok.
- Gerçek veriler (ürünler, siparişler, üyeler, ayarlar, görüntülenme
  istatistikleri) artık tarayıcıda değil, Supabase'teki `kv_store`
  tablosunda tutuluyor. Tarayıcı kapansa da, kimse siteye girmese de,
  Render yeniden başlasa da bu veriler Supabase'te aynen durur.
- **Sepet** (müşterinin eklediği ürünler) bilinçli olarak veritabanına hiç
  yazılmaz; yalnızca tarayıcıda tutulur ve istediğin gibi **1 saat
  hareketsizlikten sonra kendiliğinden temizlenir** (`index.html` içinde
  `sk_c_t` zaman damgası ile). Böylece yarım kalan sepetler veritabanını
  asla şişirmez — zaten oraya hiç gitmezler.

## 1) Supabase tarafı

1. https://supabase.com üzerinde bir proje oluştur (yoksa).
2. Sol menüden **SQL Editor** > New query'ye gir, bu klasördeki
   `supabase_schema.sql` dosyasının içeriğini yapıştırıp çalıştır (Run).
   Bu, tek bir `kv_store` tablosu ve herkese açık okuma/yazma kurallarını
   oluşturur (silme izni yoktur, veri yanlışlıkla toptan silinemez).
3. **Project Settings > API** sayfasından **Project URL**'ni kopyala
   (`https://xxxxxxxx.supabase.co` şeklinde).
4. `index.html` içinde şu satırı bul:

   ```js
   const SUPABASE_URL='https://PROJENIZ.supabase.co';
   ```

   ve `PROJENIZ` kısmını kendi proje adresinle değiştir. Anahtar
   (`SUPABASE_KEY`) zaten senin verdiğin herkese açık (publishable)
   anahtarla dolduruldu; bu anahtarın tarayıcıda görünmesi normaldir,
   gerçek koruma yukarıdaki RLS kurallarıyla sağlanır.

> Not (güvenlik): Yönetici girişi hâlâ bu site tasarımında olduğu gibi
> tarayıcı tarafında (telefon + şifre) kontrol ediliyor. Anahtar herkese
> açık olduğundan, teknik olarak biri doğrudan Supabase'e istek atıp ürün/
> sipariş verisini değiştirebilir — ama bu, mevcut tasarımda zaten (siteyi
> kaynak kodundan inceleyip yerel depolamayı değiştirerek) mümkün olan
> şeyin ötesine geçmiyor. İleride daha sıkı koruma istersen (gerçek
> Supabase Auth ile yönetici girişi) ayrıca konuşabiliriz.

## 2) GitHub'a atma

```bash
git init
git add .
git commit -m "ilk sürüm"
git branch -M main
git remote add origin <GITHUB_REPO_ADRESIN>
git push -u origin main
```

## 3) Render'da yayınlama

1. Render'da **New > Static Site** seç (Web Service değil — bu önemli).
2. GitHub reponu bağla.
3. **Build Command**: boş bırak (ya da `echo ok`).
4. **Publish directory**: `.` (kök dizin, çünkü `index.html` doğrudan
   burada).
5. Deploy'a bas.

Bu kadar. Site artık kendi linkinden her zaman açık kalır, kimse
girmese de Supabase'teki veriler yerinde durur, ve sepet 1 saat sonra
kendiliğinden boşalır.
