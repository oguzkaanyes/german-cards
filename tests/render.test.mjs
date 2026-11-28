// Run with: node --test tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { openApp } from "./harness.mjs";

const WINDOW_MAX = 5;  // the current card plus two on each side
// Appended to an action: waits for its scrolling to end, i.e. until the app's current card is the one in view.
const settle = `, new Promise((resolve) => {
  const deadline = Date.now() + 5000;
  setTimeout(function check() {
    const inView = Math.round(track.scrollLeft / track.clientWidth);
    if (!slides.length || inView === current || Date.now() > deadline) setTimeout(resolve, 100);
    else setTimeout(check, 50);
  }, 300);
})`;
const filled = "slides[current].querySelector('.card') !== null";
const builtCards = "track.querySelectorAll('.card').length";

async function withApp(options, body) {
  const app = await openApp(options);
  try {
    await body(app);
  } finally {
    await app.close();
  }
}

function type(app, text) {
  return app.evaluate(
    "searchInput.value = " + JSON.stringify(text) + ", searchInput.dispatchEvent(new Event('input'))" + settle
  );
}

test("yalnızca pencere içindeki kartlar kurulur", () => withApp({}, async (app) => {
  const total = await app.evaluate("slides.length");
  assert.ok(total > 100);
  assert.equal(await app.evaluate("track.children.length"), total);
  assert.ok(await app.evaluate(builtCards) <= WINDOW_MAX);
  assert.equal(await app.evaluate(filled), true);
}));

test("son karta atlayınca kart dolu gelir", () => withApp({}, async (app) => {
  await app.evaluate("lastBtn.click()" + settle);
  assert.equal(await app.evaluate("current === slides.length - 1"), true);
  assert.equal(await app.evaluate(filled), true);
  assert.ok(await app.evaluate(builtCards) <= WINDOW_MAX);
}));

test("kayıtlı konumla açılışta o kart dolu gelir", async () => {
  let id;
  await withApp({}, async (app) => {
    id = await app.evaluate("slides[400].dataset.id");
  });
  const storage = { "wortkarten:lang": "tr", "wortkarten:lastCardId:notes": id };
  await withApp({ storage }, async (app) => {
    assert.equal(await app.evaluate("currentId()"), id);
    assert.equal(await app.evaluate("current"), 400);
    assert.equal(await app.evaluate(filled), true);
    assert.equal(await app.evaluate("slides[current].querySelector('.word, h1, h2').textContent.length > 0"), true);
    assert.ok(await app.evaluate(builtCards) <= WINDOW_MAX);
  });
});

test("arama sonucu boşalıp geri gelince deste çalışır", () => withApp({}, async (app) => {
  const total = await app.evaluate("slides.length");
  await type(app, "zzzzqqq");
  assert.equal(await app.evaluate("slides.length"), 0);
  assert.equal(await app.evaluate("emptyBox.hidden"), false);
  await type(app, "");
  assert.equal(await app.evaluate("slides.length"), total);
  assert.equal(await app.evaluate(filled), true);
}));

const learnCurrent = "slides[current].querySelector('.learn').click()" + settle;
const firstIds = (n) => "slides.slice(0, " + n + ").map((s) => s.dataset.id)";

test("öğrenildi işaretlemek desteyi yeniden kurmaz", () => withApp({}, async (app) => {
  await app.evaluate("goTo(10, false)" + settle);
  const before = await app.evaluate("({ total: slides.length, id: currentId(), next: slides[11].dataset.id })");
  await app.evaluate("slides[0].dataset.mark = 'kept'");
  await app.evaluate(learnCurrent);
  assert.equal(await app.evaluate("slides.length"), before.total - 1);
  assert.equal(await app.evaluate("track.children.length"), before.total - 1);
  assert.equal(await app.evaluate("currentId()"), before.next);
  assert.equal(await app.evaluate(filled), true);
  assert.equal(await app.evaluate("slides[0].dataset.mark"), "kept");  // the same DOM node is still there
  assert.equal(await app.evaluate("learned.has(" + JSON.stringify(before.id) + ")"), true);
  assert.equal(await app.evaluate("counter.textContent"), "11 / " + (before.total - 1));
  assert.equal(await app.evaluate("learnedCount.textContent.trim()"), "1");
  assert.equal(await app.evaluate("localStorage.getItem('wortkarten:lastCardId:notes')"), before.next);
  assert.equal(await app.evaluate("Math.round(track.scrollLeft / track.clientWidth)"), 10);
}));

test("son kart işaretlenince bir öncekine düşer", () => withApp({}, async (app) => {
  await app.evaluate("lastBtn.click()" + settle);
  const before = await app.evaluate("({ total: slides.length, previous: slides[slides.length - 2].dataset.id })");
  await app.evaluate("slides[0].dataset.mark = 'kept'");
  await app.evaluate(learnCurrent);
  assert.equal(await app.evaluate("current"), before.total - 2);
  assert.equal(await app.evaluate("currentId()"), before.previous);
  assert.equal(await app.evaluate(filled), true);
  assert.equal(await app.evaluate("slides[0].dataset.mark"), "kept");
}));

test("tek kalan kart işaretlenince boş durum mesajı çıkar", async () => {
  let ids;
  await withApp({}, async (app) => { ids = await app.evaluate(firstIds(1)); });
  const storage = { "wortkarten:lang": "tr", "wortkarten:saved": JSON.stringify(ids) };
  await withApp({ storage }, async (app) => {
    await app.evaluate("document.querySelector('[data-tab=saved]').click()" + settle);
    assert.equal(await app.evaluate("slides.length"), 1);
    await app.evaluate(learnCurrent);
    assert.equal(await app.evaluate("slides.length"), 0);
    assert.equal(await app.evaluate("emptyBox.hidden"), false);
    assert.equal(await app.evaluate("emptyBox.textContent.length > 0"), true);
    assert.equal(await app.evaluate("track.hidden"), true);
    assert.equal(await app.evaluate("nav.hidden"), true);
  });
});

test("işaretlemeden sonra filtre menüsü sayıları güncellenir", () => withApp({}, async (app) => {
  const total = await app.evaluate("slides.length");
  assert.equal(await app.evaluate("filterList.querySelector('.badge').textContent"), String(total));
  await app.evaluate(learnCurrent);
  assert.equal(await app.evaluate("filterList.querySelector('.badge').textContent"), String(total - 1));
}));

test("filtredeki son kart işaretlenince tüm deste gösterilir", async () => {
  let day, total;
  await withApp({}, async (app) => {
    total = await app.evaluate("slides.length");
    day = await app.evaluate("[...countBy(tabCards(), dateKey)].sort((a, b) => a[1] - b[1])[0]");
  });
  const storage = { "wortkarten:lang": "tr", "wortkarten:filter:notes": day[0] };
  await withApp({ storage }, async (app) => {
    assert.equal(await app.evaluate("slides.length"), day[1]);
    for (let i = 0; i < day[1]; i++) await app.evaluate(learnCurrent);
    assert.equal(await app.evaluate("filter"), "");
    assert.equal(await app.evaluate("slides.length"), total - day[1]);
    assert.equal(await app.evaluate(filled), true);
    assert.equal(await app.evaluate("emptyBox.hidden"), true);
  });
});

test("Gemerkt sekmesinde kaydı kaldırmak yalnızca o kartı çıkarır", async () => {
  let ids;
  await withApp({}, async (app) => { ids = await app.evaluate(firstIds(5)); });
  const storage = { "wortkarten:lang": "tr", "wortkarten:saved": JSON.stringify(ids) };
  await withApp({ storage }, async (app) => {
    await app.evaluate("document.querySelector('[data-tab=saved]').click()" + settle);
    assert.equal(await app.evaluate("slides.length"), 5);
    await app.evaluate("slides[0].dataset.mark = 'kept'");
    await app.evaluate("goTo(2, false)" + settle);
    const next = await app.evaluate("slides[3].dataset.id");
    await app.evaluate("slides[current].querySelector('.save').click()" + settle);
    assert.equal(await app.evaluate("slides.length"), 4);
    assert.equal(await app.evaluate("currentId()"), next);
    assert.equal(await app.evaluate("slides[0].dataset.mark"), "kept");
    assert.equal(await app.evaluate("savedCount.textContent.trim()"), "4");
  });
});

test("cards.json ve verbs.json paralel istenir", () => withApp({}, async (app) => {
  const cards = app.requests.find((r) => r.url.endsWith("/cards.json"));
  const verbs = app.requests.find((r) => r.url.endsWith("/verbs.json"));
  assert.ok(cards.finishedAt != null);
  assert.ok(verbs.startedAt < cards.finishedAt);
}));

test("cards.json yüklenemezse hata mesajı görünür", async () => {
  const options = { waitFor: "document.body.innerText.includes('cards.json')", blocked: ["*cards.json*"] };
  await withApp(options, async (app) => {
    assert.equal(await app.evaluate("document.body.innerText.includes('cards.json yüklenemedi')"), true);
    assert.equal(await app.evaluate("topbar.hidden"), true);
  });
});

test("art arda ileri basınca görünen kart hep dolu", () => withApp({}, async (app) => {
  const blanks = await app.evaluate(`new Promise((resolve) => {
    let blank = 0, frames = 0;
    for (let i = 0; i < 8; i++) nextBtn.click();
    (function sample() {
      const index = Math.round(track.scrollLeft / track.clientWidth);
      if (slides[index] && !slides[index].firstChild) blank++;
      if (++frames < 150) requestAnimationFrame(sample);
      else resolve(blank);
    })();
  })`);
  assert.equal(blanks, 0);
  assert.equal(await app.evaluate("current"), 8);
  assert.equal(await app.evaluate(filled), true);
}));

test("End ve Home tuşlarıyla varılan kart dolu gelir", () => withApp({}, async (app) => {
  const press = (key) => app.evaluate(
    "document.dispatchEvent(new KeyboardEvent('keydown', { key: '" + key + "', bubbles: true }))" + settle
  );
  await press("End");
  assert.equal(await app.evaluate("current === slides.length - 1"), true);
  assert.equal(await app.evaluate(filled), true);
  await press("Home");
  assert.equal(await app.evaluate("current"), 0);
  assert.equal(await app.evaluate(filled), true);
}));

const user = { "wortkarten:lang": "tr", "wortkarten:nickname": "tester" };

test("rumuz kayıtlıyken yavaş gelen uzak ilerleme ilk çizimden önce uygulanır", async () => {
  let id;
  await withApp({}, async (app) => { id = await app.evaluate("slides[0].dataset.id"); });
  const remote = { prefs: { lang: "tr" }, progress: { learned: { [id]: true } } };
  await withApp({ storage: user, firebase: { delay: 700, user: remote } }, async (app) => {
    assert.equal(await app.evaluate("learned.has(" + JSON.stringify(id) + ")"), true);
    assert.equal(await app.evaluate("slides.some((s) => s.dataset.id === " + JSON.stringify(id) + ")"), false);
    assert.equal(await app.evaluate("learnedCount.textContent.trim()"), "1");
    assert.equal(await app.evaluate(filled), true);
  });
});

test("rumuz kayıtlıyken Firebase okunamazsa cihazdaki kopyayla açılır", async () => {
  await withApp({ storage: user, firebase: { delay: 100, fail: true } }, async (app) => {
    assert.ok(await app.evaluate("slides.length") > 100);
    assert.equal(await app.evaluate(filled), true);
  });
});

test("rumuz kayıtlıyken cards.json yüklenemezse hata görünür, rumuz sorulmaz", async () => {
  const options = {
    storage: user, firebase: { delay: 300, user: { prefs: { lang: "tr" } } },
    waitFor: "document.body.innerText.includes('cards.json')", blocked: ["*cards.json*"],
  };
  await withApp(options, async (app) => {
    await app.evaluate("new Promise((r) => setTimeout(r, 600))");
    assert.equal(await app.evaluate("document.body.innerText.includes('cards.json yüklenemedi')"), true);
    assert.equal(await app.evaluate("document.getElementById('nick-modal').hidden"), true);
    assert.equal(await app.evaluate("topbar.hidden"), true);
  });
});
