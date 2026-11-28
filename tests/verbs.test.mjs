// Run with: node --test tests/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { openApp } from "./harness.mjs";

const pause = (ms) => "new Promise((r) => setTimeout(r, " + ms + "))";
const openVerbs = "document.querySelector('[data-tab=verbs]').click(), " + pause(200);
const asked = "quizBox.querySelector('.word').textContent";

async function verbIds() {
  const app = await openApp();
  try {
    return await app.evaluate("allVerbs.map((v) => v.id)");
  } finally {
    await app.close();
  }
}

async function withScores(scores, body) {
  const app = await openApp({ storage: { "wortkarten:lang": "tr", "wortkarten:verbs": JSON.stringify(scores) } });
  try {
    await app.evaluate(openVerbs);
    await body(app);
  } finally {
    await app.close();
  }
}

test("bütün fiiller 7 kez doğru cevaplanınca Verben Formen sormaya devam eder", async () => {
  const ids = await verbIds();
  await withScores(Object.fromEntries(ids.map((id) => [id, 7])), async (app) => {
    assert.equal(await app.evaluate("quizBox.hidden"), false);
    assert.equal(await app.evaluate("emptyBox.hidden"), true);
    const first = await app.evaluate(asked);
    const id = await app.evaluate("allVerbs.find((v) => v.infinitiv === " + JSON.stringify(first) + ").id");
    await app.evaluate(
      "[...quizBox.querySelectorAll('.answer')].find((b) => b.textContent === verbOptions(allVerbs.find((v) => v.id === "
      + JSON.stringify(id) + ")).right).click()"
    );
    assert.equal(await app.evaluate("verbScore(" + JSON.stringify(id) + ")"), 8);
    assert.match(await app.evaluate("quizBox.querySelector('.quiz-score').textContent"), /8/);
    await app.evaluate(pause(1200));
    assert.equal(await app.evaluate("quizBox.hidden"), false);
    assert.notEqual(await app.evaluate(asked), first);
    assert.equal(await app.evaluate("verbsCount.textContent.trim()"), "");
  });
});

test("7'ye ulaşmamış fiil varken önce o sorulur", async () => {
  const ids = await verbIds();
  const scores = Object.fromEntries(ids.map((id) => [id, 7]));
  scores[ids[3]] = 2;
  await withScores(scores, async (app) => {
    const word = await app.evaluate("allVerbs.find((v) => v.id === " + JSON.stringify(ids[3]) + ").infinitiv");
    assert.equal(await app.evaluate(asked), word);
    assert.equal(await app.evaluate("verbsCount.textContent.trim()"), "1");
  });
});
