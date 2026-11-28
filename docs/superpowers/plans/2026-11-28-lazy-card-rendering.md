# Kartları Tembel Çizme — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Açılışta, filtre/sekme/arama değişiminde ve "öğrenildi"/"kaydet" işaretlemede takılmayı, destedeki kart sayısından bağımsız hale getirerek gidermek.

**Architecture:** `cards.json` statik kalır. `render()` her kart için boş bir `.slide` yer tutucusu koyar; içerik yalnızca o anki kart ve iki yanındaki 2'şer kart için `buildCard` ile kurulur ve kaydırdıkça pencere kayar. İşaretleme, desteyi yeniden kurmak yerine tek slaytı çıkarır. Açılıştaki üç yükleme paralel başlar.

**Tech Stack:** Tek dosyalık `index.html` (vanilla JS, build yok). Testler: Node 22 `node --test` + yerel Google Chrome (headless, CDP üzerinden; yeni bağımlılık yok).

**Spec:** `docs/superpowers/specs/2026-11-28-lazy-card-rendering-design.md`

## Global Constraints

- `cards.json` ve `verbs.json` biçimi ve konumu değişmez; Firebase'e kart verisi yazılmaz.
- Quiz, Lücke, Artikel, Verben ekranlarına ve görsel tasarıma dokunulmaz.
- Kaydırma alanlarının çevresine kalıcı 3D transform, `preserve-3d` veya `backface-visibility` eklenmez (iPhone WebKit dokunmatik kaydırmayı bozuyor).
- `.slide` kutusunun CSS'i (`flex: 0 0 100%`, scroll-snap) değişmez; `track.scrollLeft = index * track.clientWidth` hesabı geçerli kalır.
- Testler gerçek Firebase'e asla bağlanmaz: harness `*gstatic.com*`, `*firebaseio.com*`, `*firebasedatabase.app*` adreslerini engeller.
- npm bağımlılığı ve `package.json` eklenmez.
- Yerelde geçen test iPhone'da çalıştığını göstermez; iPhone doğrulaması kullanıcıya bırakılır ve öyle raporlanır.
- `git push` yalnızca kullanıcı isteyince yapılır (push, GitHub Pages'e yayınlar).

## Review Focus

1. Kayıtlı konum destenin ortasında/sonundayken açılış: o kart dolu gelmeli, boş kutu görünmemeli. (Task 1 testi)
2. İlk/son butonuyla atlama: varılan kart dolu olmalı. (Task 1 testi)
3. Destedeki son kartı ya da tek kalan kartı "öğrenildi" işaretleme: bir önceki karta düşmeli; deste boşaldıysa boş durum mesajı çıkmalı. (Task 2 testi)
4. İşaretlemeden sonra filtre menüsündeki tarih/bölüm sayıları ve sekme sayaçları güncel olmalı. (Task 2 testi)
5. `cards.json` yüklenemezse hata mesajı görünür kalmalı; rumuz sorusu onu örtmemeli. (Task 3 kuralı + testi)
6. iPhone'da hızlı kaydırmada boş kutu görünmesi: otomatik test edilemez, kullanıcı dener. (Task 4)

---

### Task 1: Test harness ve pencereli çizim

**Files:**
- Create: `tests/harness.mjs`
- Create: `tests/render.test.mjs`
- Modify: `index.html` — durum değişkenleri (~895-901), `buildCard`/`resetSlide`/`updateFade`/`updateAllFades` (~1271-1384), `render` (~2345-2388), `toggleSaved` (~2407), `setCurrent` (~2425)

**Interfaces:**
- Produces (harness): `openApp({ storage?: Record<string,string> }) -> Promise<{ evaluate(expr: string): Promise<any>, requests: Array<{url, startedAt, finishedAt}>, close(): Promise<void> }>`
  - Depo kökünü `python3 -m http.server` ile boş bir portta sunar, Chrome'u `--headless=new --remote-debugging-port=0` ve geçici `--user-data-dir` ile başlatır, Node'un yerleşik `WebSocket`'i ile CDP'ye bağlanır.
  - Görünüm 390×844 (`Emulation.setDeviceMetricsOverride`), Firebase adresleri `Network.setBlockedURLs` ile engelli.
  - `storage` sayfa yüklenmeden önce `localStorage`'a yazılır (`Page.addScriptToEvaluateOnNewDocument`); varsayılan `{"wortkarten:lang": "tr"}`.
  - `#topbar` görünür olana kadar bekleyip döner. `evaluate`, sayfanın üst düzey `let`/`const` değişkenlerini (`slides`, `current`, `learned`, `tab`…) okuyabilir.
- Produces (index.html):
  - `const WINDOW = 2;`
  - `let deck = [];` — `slides` ile aynı sırada kart nesneleri
  - `fillSlide(index: number): void` — slayt boşsa `buildCard(deck[index])` ile doldurur
  - `emptySlide(index: number): void` — slaytın içeriğini kaldırır
  - `updateWindow(): void` — `current ± WINDOW` aralığını doldurur, dışındaki dolu slaytları boşaltır, dolu olanlarda `updateFade` çağırır
  - `buildCard(card)` artık `.slide` değil, içine konacak `.card` kökünü döndürür; yer tutucu `.slide` `data-id` taşır

- [ ] **Step 1: `tests/harness.mjs` dosyasını yukarıdaki arayüzle yaz**

- [ ] **Step 2: Başarısız testleri yaz (`tests/render.test.mjs`)**

```js
test("yalnızca pencere içindeki kartlar kurulur", async () => {
  const app = await openApp();
  const total = await app.evaluate("slides.length");
  assert.ok(total > 100);
  assert.equal(await app.evaluate("track.children.length"), total);
  assert.ok(await app.evaluate("track.querySelectorAll('.card').length") <= 5);
  assert.equal(await app.evaluate("slides[current].querySelector('.card') !== null"), true);
});

test("son karta atlayınca kart dolu gelir", async () => {
  const app = await openApp();
  await app.evaluate("lastBtn.click(), new Promise(r => setTimeout(r, 300))");
  assert.equal(await app.evaluate("current === slides.length - 1"), true);
  assert.equal(await app.evaluate("slides[current].querySelector('.card') !== null"), true);
  assert.ok(await app.evaluate("track.querySelectorAll('.card').length") <= 5);
});

test("kayıtlı konumla açılışta o kart dolu gelir", async () => {
  // önce 400. kartın id'sini oku, sonra "wortkarten:lastCardId:notes" olarak verip yeniden aç
  // assert: currentId() === o id, slides[current] dolu
});

test("arama sonucu boşalıp geri gelince deste çalışır", async () => {
  // searchInput'a "zzzzqqq" yaz + input olayı -> emptyBox görünür, slides.length === 0
  // temizle -> slides.length === total, slides[current] dolu
});
```

Her test sonunda `app.close()` çağrılır.

- [ ] **Step 3: Testlerin başarısız olduğunu gör**

Run: `node --test tests/`
Expected: ilk üç test FAIL (`.card` sayısı yüzlerce); arama testi geçebilir.

- [ ] **Step 4: `index.html` içinde pencereli çizimi uygula**

- `render()`: `deck`'i doldur, her kart için boş `.slide` (yalnızca `data-id`) ekle, `current`'ı bul, `track.scrollLeft`'i ayarla, sonra `updateWindow()` çağır (`updateAllFades()` yerine).
- `setCurrent(index)`: mevcut işlerine ek olarak `updateWindow()` çağırır.
- `resetSlide`, `updateAllFades`, `toggleSaved` içindeki `slide.querySelector(...)` çağrıları boş slaytta `null` dönebilir; boş slaytı atlasınlar.
- `resize` dinleyicisi `updateAllFades()` yerine `updateWindow()` çağırır.

- [ ] **Step 5: Testlerin geçtiğini gör**

Run: `node --test tests/`
Expected: 4 test PASS.

- [ ] **Step 6: Commit**

```bash
git add tests/ index.html docs/superpowers/
git commit -m "Render only the cards around the current one"
```

---

### Task 2: İşaretlemede tek kartı çıkarma

**Files:**
- Modify: `index.html` — `render` (~2345), `toggleSaved` (~2394), `toggleLearned` (~2414)
- Test: `tests/render.test.mjs`

**Interfaces:**
- Consumes: `deck`, `updateWindow()` (Task 1)
- Produces:
  - `showDeckState(): void` — `render()`'dan ayrılan parça: `track`/`nav`/`emptyBox` görünürlüğü ve boş durum metni
  - `removeSlide(id: string): void` — slaytı `track`, `slides` ve `deck`'ten çıkarır; `current`'ı aynı indekste (yani bir sonraki kartta) ya da sondaysa bir öncekinde bırakır; `track.scrollLeft`'i ayarlar; `updateWindow()`, `updateNav()`, `updateSavedCount()`, `buildFilterMenu()` (arama kutusu yer tutucu metniyle birlikte) ve `showDeckState()` çağırır; `KEYS.position(tab)`'ı yazar

- [ ] **Step 1: Başarısız testleri yaz**

```js
test("öğrenildi işaretlemek desteyi yeniden kurmaz", async () => {
  const app = await openApp();
  await app.evaluate("goTo(10, false), new Promise(r => setTimeout(r, 200))");
  const before = await app.evaluate("({ total: slides.length, id: currentId(), next: slides[11].dataset.id })");
  await app.evaluate("slides[0].dataset.mark = 'kept'");
  await app.evaluate("slides[current].querySelector('.learn').click()");
  assert.equal(await app.evaluate("slides.length"), before.total - 1);
  assert.equal(await app.evaluate("currentId()"), before.next);
  assert.equal(await app.evaluate("slides[0].dataset.mark"), "kept"); // aynı DOM düğümü duruyor
  assert.equal(await app.evaluate("learned.has(" + JSON.stringify(before.id) + ")"), true);
  assert.equal(await app.evaluate("counter.textContent"), "11 / " + (before.total - 1));
  assert.equal(await app.evaluate("learnedCount.textContent.trim()"), "1");
});

test("son kart işaretlenince bir öncekine düşer", async () => {
  // lastBtn ile sona git, .learn tıkla -> current === slides.length - 1, slides[current] dolu
});

test("tek kalan kart işaretlenince boş durum mesajı çıkar", async () => {
  // aramayı tek sonuca daralt (o kartın tam kelimesi), .learn tıkla
  // -> slides.length === 0, emptyBox.hidden === false, track.hidden === true
});

test("işaretlemeden sonra filtre menüsü sayıları güncellenir", async () => {
  // ilk kartın tarihine ait menü öğesindeki sayıyı oku, .learn tıkla, sayı 1 azalmış olmalı
});

test("Gemerkt sekmesinde kaydı kaldırmak yalnızca o kartı çıkarır", async () => {
  // storage: "wortkarten:saved" = ilk 5 kartın id'leri; saved sekmesine geç
  // slides[0].dataset.mark = 'kept'; 3. karta git, .save tıkla
  // -> slides.length === 4, slides[0].dataset.mark === 'kept', savedCount "4"
});
```

- [ ] **Step 2: Testlerin başarısız olduğunu gör**

Run: `node --test tests/`
Expected: `dataset.mark` kontrolleri FAIL (deste yeniden kuruluyor).

- [ ] **Step 3: `showDeckState()` ve `removeSlide(id)` yaz; `toggleLearned` ile Gemerkt'teki `toggleSaved` dalı `render(...)` yerine `removeSlide(id)` çağırsın**

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `node --test tests/`
Expected: 9 test PASS.

- [ ] **Step 5: Commit**

```bash
git add tests/ index.html
git commit -m "Remove a single slide when a card is marked instead of rebuilding the deck"
```

---

### Task 3: Açılış yüklemelerini paralel başlatma

**Files:**
- Modify: `index.html` — `load()` (~2535-2600)
- Test: `tests/render.test.mjs`

**Interfaces:**
- Consumes: mevcut `connectUser()`, `showStatus()`
- Produces: `load()` davranışı aynı, sıralama değişir

Kurallar:
- `cards.json` ve `verbs.json` istekleri aynı anda başlar.
- Cihazda rumuz kayıtlıysa (`readStorage(KEYS.nickname)`), `connectUser()` de aynı anda başlar. Rumuz yoksa bugünkü gibi kartlar doğrulandıktan sonra çağrılır; böylece rumuz sorusu bir `cards.json` hatasını örtmez.
- İlk `render()` üçü de bittikten sonra yapılır; `loadPrefs()` `connectUser()` bittikten sonra çalışır (uzak kopya önceliklidir).
- Hata mesajları ve sırası bugünküyle aynıdır; `cards.json` hatasında `connectUser()` sonucu yok sayılır.

- [ ] **Step 1: Başarısız testi yaz**

```js
test("cards.json ve verbs.json paralel istenir", async () => {
  const app = await openApp();
  const cards = app.requests.find((r) => r.url.endsWith("/cards.json"));
  const verbs = app.requests.find((r) => r.url.endsWith("/verbs.json"));
  assert.ok(verbs.startedAt < cards.finishedAt);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `node --test tests/`
Expected: FAIL (`verbs.json`, `cards.json` bittikten sonra başlıyor).

- [ ] **Step 3: `load()`'u yukarıdaki kurallara göre düzenle**

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `node --test tests/`
Expected: 10 test PASS.

- [ ] **Step 5: Commit**

```bash
git add tests/ index.html
git commit -m "Start the card, verb and progress loads in parallel"
```

---

### Task 4: Ölçüm ve iPhone doğrulaması

**Files:**
- Create: `tests/measure.mjs` (harness'i kullanan küçük betik; test değil)

- [ ] **Step 1: `tests/measure.mjs` yaz** — Notizen destesinde `render()` süresini ve bir kartı "öğrenildi" işaretleme süresini (tıklamadan sonraki ilk `requestAnimationFrame`'e kadar) 5'er kez ölçüp ortancayı yazdırır.

- [ ] **Step 2: Önce/sonra karşılaştır**

Çalışma ağacı temizken (Task 3 commit edilmiş olmalı) çalıştır:

Run: `git show a98a18c:index.html > index.html && node tests/measure.mjs; git checkout HEAD -- index.html && node tests/measure.mjs`
Expected: yeni sürümde iki süre de eskisinin küçük bir kesri; iki çıktıyı kullanıcıya raporla.

- [ ] **Step 3: Commit**

```bash
git add tests/measure.mjs
git commit -m "Add a render timing script"
```

- [ ] **Step 4: Kullanıcıya push için sor**; onay gelirse `git push`, ardından iPhone'da şunları denemesini iste: açılış, filtre değiştirme, hızlı kaydırma (boş kutu görünüyor mu), "öğrenildi" işaretleme, kart çevirme, telefonu döndürme.
