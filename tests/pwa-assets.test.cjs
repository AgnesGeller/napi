const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const listeners = {}; const stored = new Map(); let offline = false; let installed = [];
  class AssetRequest { constructor(url, options) { this.url = url; Object.assign(this, options); } }
  const response = body => ({ body, clone() { return response(body); } });
  const context = {
    self: { location: { origin: 'https://example.test' }, addEventListener(type, fn) { listeners[type] = fn; }, skipWaiting() {} },
    URL, Request: AssetRequest,
    caches: {
      async open() { return { async addAll(requests) { installed = requests; }, async put(key, value) { stored.set(key.url || key, value); } }; },
      async match(key) { return stored.get(key.url || key); }
    },
    async fetch(request, options) {
      if (offline) throw new Error('offline');
      // Egy frissen közzétett HTML mellett a HTTP-cache még régi scriptet adhat.
      return response(options?.cache === 'no-cache' ? 'current' : 'old-without-search');
    }
  };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), context);
  let installation; listeners.install({ waitUntil(promise) { installation = promise; } }); await installation;
  assert.ok(installed.length > 0);
  assert.ok(installed.every(request => request.cache === 'no-cache'), 'Telepítéskor sem kerülhet vissza régi HTTP-cache fájl.');
  for (const [mode, destination, url] of [['navigate', 'document', '/'], ['cors', 'script', '/js/app.js?v=new'], ['cors', 'style', '/css/style.css?v=new']]) {
    let result;
    const request = { method: 'GET', mode, destination, url: 'https://example.test' + url };
    listeners.fetch({ request, respondWith(promise) { result = promise; } });
    assert.equal((await result).body, 'current', 'Online a friss fájlt kell használni a régi HTTP-cache helyett.');
    offline = true;
    listeners.fetch({ request, respondWith(promise) { result = promise; } });
    assert.equal((await result).body, 'current', 'Offline a már frissített fájl maradjon elérhető.');
    offline = false;
  }
  let intercepted = false;
  listeners.fetch({ request: { method: 'GET', url: 'https://external.test/data' }, respondWith() { intercepted = true; } });
  assert.equal(intercepted, false);
  console.log('PWA: friss telepítés, HTML/JS/CSS újraellenőrzés és offline visszatérés: OK');
})().catch(error => { console.error(error); process.exitCode = 1; });
