// Opens the app in a local headless Chrome and lets a test evaluate expressions in the page.
// No dependencies: Node 22's built-in WebSocket speaks the Chrome DevTools Protocol.
// Firebase is blocked, so tests never read or write the real progress database.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BLOCKED = ["*gstatic.com*", "*firebaseio.com*", "*firebasedatabase.app*"];

// Resolves with the first regex match found in the stream's output.
function firstMatch(stream, regex, what) {
  return new Promise((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => reject(new Error("Timed out waiting for " + what + ": " + seen)), 15000);
    stream.on("data", (chunk) => {
      seen += chunk;
      const match = seen.match(regex);
      if (match) {
        clearTimeout(timer);
        resolve(match);
      }
    });
  });
}

// A stand-in for the Firebase SDK (the real one stays blocked): reading the user takes `delay` ms and
// yields `user`, or fails when `fail` is set. Writes go nowhere.
function firebaseStub({ delay = 0, user = null, fail = false }) {
  return `window.firebase = (() => {
    const ref = {
      once: () => new Promise((resolve, reject) => setTimeout(() => {
        if (${JSON.stringify(fail)}) reject(new Error("offline"));
        else resolve({ val: () => (${JSON.stringify(user)}) });
      }, ${Number(delay)})),
      child: () => ref,
      set: () => Promise.resolve(),
      update: () => Promise.resolve(),
      remove: () => Promise.resolve(),
    };
    const db = { ref: () => ref };
    const sdk = { apps: [], initializeApp() { sdk.apps.push(1); } };
    sdk.database = Object.assign(() => db, { ServerValue: { TIMESTAMP: 0 } });
    return sdk;
  })();`;
}

export async function openApp({
  storage = { "wortkarten:lang": "tr" }, waitFor = "!topbar.hidden", blocked = [], firebase = null,
} = {}) {
  const profile = mkdtempSync(join(tmpdir(), "wortkarten-test-"));
  const server = spawn("python3", ["-u", "-m", "http.server", "0", "--bind", "127.0.0.1"], { cwd: ROOT });
  const chrome = spawn(CHROME, [
    "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
    "--no-first-run", "--no-default-browser-check", "about:blank",
  ]);
  let socket;

  async function close() {
    if (socket) socket.close();
    chrome.kill();
    server.kill();
    await new Promise((resolve) => (chrome.exitCode == null ? chrome.once("exit", resolve) : resolve()));
    // Chrome's helper processes can still be writing to the profile for a moment; leftovers in the temp folder are harmless.
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) {}
  }

  try {
    const [, port] = await firstMatch(server.stdout, /port (\d+)/, "the web server");
    const [, endpoint] = await firstMatch(chrome.stderr, /DevTools listening on (ws:\S+)/, "Chrome");

    socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve);
      socket.addEventListener("error", () => reject(new Error("Could not connect to Chrome")));
    });

    const pending = new Map();
    const requests = [];
    const byId = new Map();
    let nextId = 0;
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id != null) {
        const waiter = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
      } else if (message.method === "Network.requestWillBeSent") {
        const entry = { url: message.params.request.url, startedAt: message.params.timestamp, finishedAt: null };
        byId.set(message.params.requestId, entry);
        requests.push(entry);
      } else if (message.method === "Network.loadingFinished" || message.method === "Network.loadingFailed") {
        const entry = byId.get(message.params.requestId);
        if (entry) entry.finishedAt = message.params.timestamp;
      }
    });
    let sessionId;
    function send(method, params = {}) {
      const id = ++nextId;
      socket.send(JSON.stringify({ id, method, params, sessionId }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    }

    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }));
    await send("Page.enable");
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: [...BLOCKED, ...blocked] });
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "for (const [k, v] of Object.entries(" + JSON.stringify(storage) + ")) localStorage.setItem(k, v);",
    });

    if (firebase) await send("Page.addScriptToEvaluateOnNewDocument", { source: firebaseStub(firebase) });

    async function evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) {
        const details = result.exceptionDetails;
        throw new Error((details.exception && details.exception.description) || details.text);
      }
      return result.result.value;
    }

    await send("Page.navigate", { url: "http://127.0.0.1:" + port + "/index.html" });
    const deadline = Date.now() + 15000;
    for (;;) {
      let ready = false;
      try { ready = await evaluate(waitFor); } catch (e) {}
      if (ready) break;
      if (Date.now() > deadline) throw new Error("The app did not reach: " + waitFor);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    return { evaluate, requests, close };
  } catch (e) {
    await close();
    throw e;
  }
}
