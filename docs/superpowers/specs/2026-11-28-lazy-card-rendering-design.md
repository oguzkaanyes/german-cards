# Kartları tembel çizme — kısa tasarım

Tarih: 2026-11-28

## Amaç ve neden

Uygulama açılışta, filtre/sekme/arama değişiminde ve bir kart "öğrenildi" işaretlendiğinde takılıyor.
Üçü de aynı yerden geçiyor: `render()` o destedeki bütün kartları (Notizen'de ~700) tek seferde DOM'a
kuruyor, sonra `updateAllFades()` hepsini tek tek ölçüyor. Kelime eklendikçe bu ağırlaşıyor.

## Hedefler

- Açılış, filtre/sekme/arama değişimi ve "öğrenildi"/"kaydet" işaretleme, deste boyutundan bağımsız
  olarak akıcı olsun.
- Görünüm ve davranış aynı kalsın: kaydırma, snap, sayaç, ilk/son butonları, kart çevirme, konum hatırlama.

## Hedef olmayanlar

- `cards.json`'u Firebase'e taşımak ya da parçalara bölmek.
- Quiz, Lücke, Artikel, Verben ekranlarında değişiklik.
- Görsel tasarım değişikliği.

## Kaçınılacaklar

- Çevrimdışı kullanımın, aramanın veya ilerleme senkronunun bozulması.
- Kaydırma alanlarının çevresinde kalıcı 3D transform (iPhone WebKit'te dokunmatik kaydırmayı bozuyor).

## Yaklaşımlar

1. **Kartları Firebase'den tembel yüklemek** (ilk fikir). Elendi: takılma ağdan değil DOM boyutundan
   geliyor; kart geçişinde ve işaretlemede ağdan veri okunmuyor. Arama ve quiz şıkları tüm listeyi
   istediği için karmaşıklık ve çevrimdışı sorun getirir.
2. **`cards.json`'u tarihe/bölüme göre ayrı dosyalara bölmek.** Elendi: aynı sebep; indirme küçülür ama
   çizim maliyeti aynı kalır.
3. **Çizimi pencerelemek (seçilen).** Veri aynen kalır; yalnızca görünen kart ve komşuları kurulur.
   Asıl darboğazı doğrudan giderir, veri ve senkron tarafına dokunmaz.

## Tasarım

- **Yer tutucular:** `render()` destedeki her kart için yalnızca boş bir `.slide` (içinde `data-id`)
  ekler. Böylece şeridin genişliği, scroll-snap ve `scrollLeft = index * clientWidth` hesabı aynı kalır.
- **Pencere:** O anki kart ve iki yanındaki 2'şer kartın içeriği `buildCard` ile kurulur. `setCurrent`
  her değişimde pencereyi kaydırır: yeni komşular dolar, pencere dışına çıkanların içeriği boşaltılır.
  İlk/son butonu ve konuma atlama da aynı yoldan geçer.
- **Tek kart çıkarma:** `toggleLearned` ve Gemerkt sekmesindeki `toggleSaved`, desteyi yeniden kurmak
  yerine yalnızca o slaytı şeritten ve `slides` dizisinden çıkarır, sonra pencereyi, sayacı ve
  navigasyonu günceller. Deste boşalırsa mevcut boş durum mesajı gösterilir.
- **Ölçüm:** `updateFade` yalnızca içeriği kurulu slaytlarda çalışır; `resetSlide` boş slaytı atlar.
- **Açılış:** `cards.json`, `verbs.json` ve Firebase kullanıcı okuması sırayla değil paralel başlar;
  ilk çizim üçü de bitince yapılır (uzak ilerleme kopyası hâlâ önceliklidir).

## Uygulayana bırakılanlar

- Pencere genişliğinin kesin değeri (±2 başlangıç), boşaltmanın anında mı gecikmeli mi yapılacağı.
- Hızlı kaydırmada boş kart görünmemesi için gereken ayar.

## Doğrulama

- Masaüstünde: 700 kartlık destede `render()` ve "öğrenildi" süresi önce/sonra ölçülür.
- iPhone Safari'de kaydırma, snap ve işaretleme kullanıcı tarafından denenir; yerelde geçmesi
  iPhone'da çalıştığını göstermez.
