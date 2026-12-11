# Fuzzy Times: Belirsiz Etkinlik Saatleri

*[English](README.md)*

**Google Takvim'in web sürümü** için, başlangıcı ya da bitişi kesin olmayan etkinlikleri **solarak** gösteren bir Chrome eklentisi.

"Toplantı 14:00'te başlıyor ama ne zaman biteceği belli değil" gibi durumlarda etkinlik tam 15:00'te bitiyormuş gibi görünmez; alt kısmı yavaşça saydamlaşır. Solma **gün** ve **hafta** görünümünde çizilir; **ay** ve **program** görünümünde saat yazısına işaret eklenir (`~14:00` civarı, `14:00+` veya sonrası, `≤14:00` veya öncesi).

<p align="center">
  <img src="docs/images/calendar-event.png" alt="Hafta görünümünde 14:30'dan 18:30 civarına kadar süren Team Meeting etkinliği; alt kısmı çizgilerle soluyor" width="267">
</p>

*Ekran görüntüleri eklentinin İngilizce arayüzünden.*

**Diller:** English, Türkçe, Deutsch, Français, Español, Português (Brasil), 日本語, Azərbaycan dili. Eklenti Google Takvim'in dilini kullanır; ayarlardan başka bir dil de seçebilirsin.

## Kurulum

### Chrome Web Mağazası'ndan (önerilen)

**[Fuzzy Times'ı Chrome Web Mağazası'ndan](https://chromewebstore.google.com/detail/fuzzy-times-approximate-e/ehnmfeagibegjdeonpflahggiloacpbm)** kur, sonra Google Takvim sekmesini yenile. Bu sürüm kendiliğinden güncellenir.

> **GitHub kurulumundan mı geçiyorsun?** Mağaza sürümü Chrome için ayrı bir eklentidir, eskisinin verilerini görmez. Eski kopyada **Ayarlar → Veriler → Kayıtlı etkinlik ayarlarını dışa aktar**'ı kullan, onu `chrome://extensions`'tan kaldır, mağazadan kur, sonra yenisinin ayarlarında **İçe aktar**'ı kullan.

### GitHub'dan (elle)

1. Bu deponun **Releases** sayfasını aç (ana sayfanın sağ tarafında) ve en son sürümün `.zip` dosyasını indir. (Yeşil **Code → Download ZIP** düğmesi ise henüz yayınlanmamış geliştirme sürümünü indirir.)
2. Silmeyeceğin bir yere çıkar (ör. `Belgeler\fuzzy-times`).
3. Chrome'da `chrome://extensions` adresini aç.
4. Sağ üstten **Geliştirici modu**'nu aç.
5. **Paketlenmemiş öğe yükle**'ye tıkla ve çıkardığın klasörü seç (içinde `manifest.json` olan klasör).
6. Google Takvim sekmesini yenile.

> Chrome eklentiyi her açılışta bu klasörden okur; klasörü taşıma ya da silme.

### GitHub kurulumunu güncelleme

Chrome Web Mağazası sürümü kendiliğinden güncellenir. GitHub'dan kurulan eklentiler kendiliğinden güncellenmez. Yeni sürümlerden haberdar olmak için deponun üstündeki **Watch → Custom → Releases**'i seç. Güncellemek için:

1. Yeni sürümün `.zip` dosyasını indir ve çıkar.
2. İçindekileri **mevcut klasörünün içine** kopyala, eski dosyaların üzerine yazılsın. Klasör aynı kalsın.
3. `chrome://extensions` sayfasında Fuzzy Times'ın yenileme düğmesine (↻) bas.
4. Google Takvim sekmesini yenile.

> **Neden aynı klasör?** Chrome paketlenmemiş bir eklentinin kimliğini klasörün konumundan belirler. Yeni sürümü başka bir klasörden yüklersen Chrome onu başka bir eklenti sayar; ayarların ve kayıtlı hata payların görünmez. Garanti olsun diye önce yedek al: **Ayarlar → Veriler → Kayıtlı etkinlik ayarlarını dışa aktar**. Yine de yeni bir klasöre geçtiysen orada **İçe aktar**'ı kullan ve eski kopyayı kaldır.

## Kullanım

### Hızlı oluşturma penceresinden (en kolay yol)

Boş bir saate tıkla; başlık alanının altında iki düğme çıkar: **~ Başlangıç belirsiz** ve **Bitiş belirsiz ~**. Önce başlığı yaz, sonra düğmeye bas (bir daha basınca kalkar). Yön ve hata payı için **Diğer seçenekler**'e geç.

### Başlıkla işaretleme

Etkinliğin başlığına `~` koy:

| Başlık | Anlamı |
|---|---|
| `Toplantı ~` | Bitiş saati belirsiz (alt kısım solar) |
| `~ Toplantı` | Başlangıç saati belirsiz (üst kısım solar) |
| `~ Toplantı ~` | İkisi de belirsiz |

İşaret başlığın içinde durduğu için telefondaki Google Takvim'de de görünür. Bilgisayarda eklenti solmayı çizer ve istersen `~` işaretini gizler.

### Ayrıntılı girmek (önerilen yol)

1. Etkinliğin tam düzenleme sayfasını aç (kalem simgesi; yeni etkinlikte **Diğer seçenekler**).
2. Açıklamanın üstünde **⏳ Belirsiz saat (Fuzzy Times)** bölümü var. **Başlangıç** ve **Bitiş** için seç:
   - **Kesin**: o uç belirsiz değil.
   - **civarı**: solmanın ortası o saate denk gelir ("2 civarı").
   - **veya sonrası**: solma o saatte başlar, ileriye uzar ("2 veya biraz sonrası").
   - **veya öncesi**: solma o saatten önce başlar, o saatte biter ("2 veya öncesi").
3. **hata payı** solmanın uzunluğudur: otomatik, 10–120 dk ya da "özel…".
4. Eklenti başlığa `~`, açıklamaya `⏳ …` satırını kendisi yazar (telefonda bu satırı görürsün).
5. **Kaydet**'e bas. **İptal** dersen hiçbir şey kaydedilmez.

![Belirsiz saat paneli: Başlangıç kesin, Bitiş civarı, özel hata payı 40 dk. Önizleme: 14:30 - ~18:30, bitişte 40 dk solma](docs/images/edit-panel.png)

Tekrarlayan bir etkinlikte (ör. ders) ayar serinin bütün tekrarlarına uygulanır.

### Ayarlar

Chrome araç çubuğundaki (yapboz menüsü) Fuzzy Times simgesine tıkla. Dili, solma görünümünü (saydamlaşma, çizgili, kesik kenar, saydamlaşma + çizgili), solmalar çakışınca ne olacağını, otomatik solma uzunluğunu ve işaretleri seçebilir; kayıtlı etkinlik ayarlarını yedekleyip temizleyebilirsin. Değişiklikler otomatik kaydedilir.

![Dört solma görünümü: saydamlaşma, çizgili, kesik kenar, saydamlaşma + çizgili](docs/images/fade-styles.png)

![Solmalar çakışınca: renkler karışsın, ışık gibi karışsın, karışmasın (üstteki örter)](docs/images/overlap-blend.png)

## Gizlilik

Fuzzy Times yalnız `calendar.google.com` üzerinde çalışır ve hiçbir yere **veri göndermez**: sunucu yok, analiz yok, takip yok. Verdiğin hata payları kendi Chrome hesabında saklanır (`chrome.storage.sync`); kayıt anahtarlarında takvim kimliği, yani çoğu zaman e-posta adresin bulunur. **Ayarlar → Veriler → Tüm verileri sil** hepsini kaldırır. Ayrıntı: [PRIVACY.md](PRIVACY.md).

## Google Takvim değişirse

Eklenti Google Takvim sayfasını okur ve Google bu sayfayı istediği zaman değiştirebilir. Fuzzy Times böyle bir durumda zarar vermeden durmak üzere yapıldı:

- Gün/hafta görünümünde saat, yazıdan değil etkinlik kutusunun **konumundan** okunur; dile bağlı değildir.
- Okuyamadığı bir etkinliğe dokunmaz, Google'ın çizdiği gibi bırakır.
- Art arda hata alırsa o sayfada **kendini durdurur** ve görünümü eski haline getirir.
- Etkinlikleri artık okuyamıyorsa araç çubuğundaki simgede **!** çıkar, ayarlar sayfası ne olduğunu anlatır. `~` işaretlerin başlıklarda durduğu için bilgi kaybolmaz.

**!** görürsen lütfen [GitHub'da bir "issue" aç](https://github.com/MuhammetEminCelik/Fuzzy-Times-Google-calendar-extension/issues).

## Bilinen sınırlar

- **Tüm gün etkinliklerinde** solacak bir saat yoktur; başlıktaki `~` olduğu gibi görünür kalır.
- Çizgili stillerde aynı yerde **üç ya da daha fazla** kuyruk üst üste gelirse yalnız en üstteki ikisi tam olarak iç içe geçer (çizgilerin iki fazı var).
- Yalnız Google Takvim'in Chrome'daki (ve Edge, Brave, Opera gibi Chromium tarayıcılardaki) **web** sürümü desteklenir.

## Sorun giderme

- **Bir şey takıldı:** `chrome://extensions` → Fuzzy Times → yeniden yükle (yuvarlak ok), sonra Takvim sekmesini yenile.
- **"Kaydedilemedi" ya da içe aktarma hatası:** Chrome'un eşitleme alanı yaklaşık 100 KB ve 512 kayda izin verir. Ayarlardaki **Veriler** bölümünden doluluğu gör; yedek al, sonra **Eski kayıtları temizle** (180 günden eski).
- **Başka bilgisayar:** Chrome'a aynı hesapla girip eşitlemeyi açtıysan ayarların taşınır; eklentiyi o bilgisayara da kur.
- **Telefon:** Android/iOS'taki Chrome eklenti çalıştırmaz. Başlıktaki `~` ve açıklamadaki `⏳` satırı yine de etkinliğin belirsiz olduğunu gösterir.

## Lisans

[MIT](LICENSE) © 2026 Muhammet Emin Çelik
