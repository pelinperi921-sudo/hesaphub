# HesapHub Kurulum Rehberi

Site **GitHub Pages**'te (ücretsiz), veritabanı, üyelik ve e-postalar **Supabase**'te (ücretsiz), botlar **GitHub Actions**'ta (ücretsiz) çalışır.

| Adres | Ne |
|---|---|
| `https://notalar.online` | Kullanıcı sitesi (PWA — telefona uygulama olarak yüklenir) |
| `https://notalar.online/admin/` | Admin paneli (ayrı PWA) |

---

## 1. Supabase projesi
1. https://supabase.com → ücretsiz hesap → **New project** (bölge: *Frankfurt*).
2. **SQL Editor** → `supabase/schema.sql` dosyasının tamamını yapıştır → **Run**.
3. **Project Settings → API** sayfasından şunları not al: `Project URL`, `anon public` anahtarı, `service_role` anahtarı (**gizli**, kimseyle paylaşma).

## 2. Üyelik ve e-posta ayarları
**Authentication → URL Configuration**
- Site URL: `https://notalar.online`
- Redirect URLs: `https://notalar.online/**`

**Authentication → Providers**
- *Email*: açık, "Confirm email" açık (kayıtta doğrulama e-postası gider).
- *Google* (Gmail ile giriş): Google Cloud Console → APIs & Services → Credentials → **OAuth client ID** (Web).
  Yetkili yönlendirme adresi: `https://<PROJE>.supabase.co/auth/v1/callback`. Çıkan Client ID / Secret'ı Supabase'e yapıştır.

**E-posta gönderimi (önemli):** Supabase'in yerleşik e-postası saatte birkaç e-postayla sınırlıdır. Ücretsiz bir SMTP bağla:
Brevo (günde 300 e-posta ücretsiz) → SMTP anahtarı al → Supabase **Authentication → SMTP Settings**'e gir.
Şablonları Türkçeleştirmek için **Authentication → Email Templates**.

## 3. Kendini admin yap
Siteden normal şekilde kayıt ol, sonra SQL Editor'de:
```sql
update profiles set role = 'admin' where username = 'KULLANICI_ADIN';
```

## 4. Shopier (bakiye yükleme)
1. Shopier bireysel hesap → **Entegrasyonlar → API Kullanıcısı** → API Key ve API Secret al.
2. Shopier panelinde geri dönüş (callback) adresi: `https://<PROJE>.supabase.co/functions/v1/shopier-callback`
3. Bilgisayarda Supabase CLI ile fonksiyonları yükle:
```bash
npx supabase login
npx supabase link --project-ref <PROJE>
npx supabase secrets set SHOPIER_API_KEY=... SHOPIER_API_SECRET=... SITE_URL=https://notalar.online
npx supabase functions deploy shopier-pay
npx supabase functions deploy shopier-callback --no-verify-jwt
```
> Shopier'e başvururken ne sattığını (dijital ürün / oyun hesabı) açıkça belirt ve onay al.
> İlk gerçek ödemeden önce küçük bir tutarla (10 ₺) test et.

## 5. GitHub ayarları
**Settings → Secrets and variables → Actions → New repository secret**
- `SUPABASE_URL` → Project URL
- `SUPABASE_ANON_KEY` → anon public anahtar
- `SUPABASE_SERVICE_KEY` → service_role anahtar (sadece botlar kullanır)

İsteğe bağlı **Variables** sekmesi: `PRICE_MARKUP` = `1.10` → çekilen ilan fiyatlarına %10 ekler.

**Settings → Pages → Source: GitHub Actions**, **Custom domain: `notalar.online`**, sonra **Enforce HTTPS**.

## 6. GoDaddy DNS (notalar.online)
GoDaddy → Alan adım → **DNS** → mevcut `A @` kayıtlarını sil, şunları ekle:

| Tür | Ad | Değer |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | pelinperi921-sudo.github.io |

Yayılması 10 dk – birkaç saat sürebilir.

## 7. Botlar
- Her 30 dakikada bir otomatik çalışır. Hemen çalıştırmak için: **Actions → Bot → Run workflow**.
- **Admin → Botlar**: site ekle / çıkar / kapat, liste sayfalarını ve seçicileri düzenle.
- **Admin → Oyunlar**: oyun ekle / çıkar. Botlar yalnızca aktif oyunların anahtar kelimelerini ilan başlıklarında arar
  (Valorant eklemek için: ad `Valorant`, anahtar kelime `valorant`).
- Bir siteden "0 ilan" geliyorsa sitenin tasarımı değişmiştir veya GitHub sunucularını engelliyordur; Admin → Botlar'dan seçicileri güncelle.
- Kaynak siteler izin verdiği sürece çalıştır; siteler API veya veri dosyası verirse bota eklemek daha sağlamdır.

## Nasıl çalışır?
1. Kullanıcı Gmail/Google ya da kullanıcı adı + şifre ile üye olur (şifre sıfırlama e-postayla).
2. Bakiye yükler (Shopier) → bakiye otomatik eklenir.
3. İlanı bakiyesiyle alır → admin'e anında bildirim düşer.
4. Admin **Siparişler**'den hesap bilgisini yazıp "Teslim Et"e basar → kullanıcıya bildirim gider, bilgiler sipariş sayfasında görünür.
5. Sorunda kullanıcı destek talebi açar, admin **Destek**'ten canlı yanıtlar.
6. Kullanıcılar kendi ilanlarını (en fazla 5 resim) ekleyebilir; admin onayından sonra yayınlanır.
