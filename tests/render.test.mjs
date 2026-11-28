// Run with: node --test tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { openApp } from "./harness.mjs";

const WINDOW_MAX = 5;  // the current card plus two on each side
const settle = ", new Promise((r) => setTimeout(r, 300))";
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
