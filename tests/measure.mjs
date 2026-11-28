// Prints how long the notes deck takes to draw and how long marking a card as learned takes.
// Run with: node tests/measure.mjs
import { openApp } from "./harness.mjs";

const RUNS = 5;
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
// Time until the browser has laid out and painted the result, not just until the script returns.
const timed = (action) => `new Promise((resolve) => {
  const start = performance.now();
  ${action};
  requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start), 0));
})`;

const app = await openApp();
try {
  const cards = await app.evaluate("slides.length");
  const render = [];
  const learn = [];
  for (let i = 0; i < RUNS; i++) render.push(await app.evaluate(timed("render(currentId())")));
  for (let i = 0; i < RUNS; i++) learn.push(await app.evaluate(timed("slides[current].querySelector('.learn').click()")));
  console.log(cards + " cards · draw deck: " + median(render).toFixed(1) + " ms · mark learned: " + median(learn).toFixed(1) + " ms");
} finally {
  await app.close();
}
