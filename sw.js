/* Asie 2027 · service worker
   - l'appli s'ouvre même sans réseau (dernière version gardée)
   - les photos privées sont chargées avec la connexion de la personne, puis gardées sur le téléphone
   - les notifications du voyage */
const V = "asie8-app-11";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
let CONF = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function conf() {
  if (CONF) return CONF;
  try { const r = await (await caches.open("asie8-cfg")).match("cfg"); CONF = r ? await r.json() : null; } catch (e) {}
  return CONF;
}
self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("asie8-app-") && k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.t === "cfg") { CONF = d.cfg; e.waitUntil(caches.open("asie8-cfg").then(c => c.put("cfg", new Response(JSON.stringify(d.cfg))))); }
});

self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.hostname === "cdn.jsdelivr.net") return e.respondWith(cacheFirst(req, "asie8-cdn"));
  if (u.hostname === "server.arcgisonline.com") return e.respondWith(tile(req));
  if (u.origin !== location.origin) return;
  const scope = new URL(self.registration.scope).pathname, rel = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : u.pathname;
  if (rel.startsWith("ph/")) return e.respondWith(photo(decodeURIComponent(rel.slice(3))));
  if (rel.startsWith("tex/")) return e.respondWith(cacheFirst(req, "asie8-tex"));
  if (req.mode === "navigate" || rel === "" || rel === "index.html") return e.respondWith(netFirst(req));
  e.respondWith(cacheFirst(req, V));
});
async function netFirst(req) {
  const c = await caches.open(V);
  try { const r = await fetch(new Request(req.url, { cache: "no-store", credentials: "same-origin" })); if (r.ok) c.put("index.html", r.clone()); return r; }
  catch (e) { return (await c.match("index.html")) || (await c.match("./")) || Response.error(); }
}
async function cacheFirst(req, name) {
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") c.put(req, r.clone());
  return r;
}
/* image satellite : gardée sur le téléphone (environ 1 500 morceaux au plus) pour revoir les lieux sans réseau */
async function tile(req) {
  const c = await caches.open("asie8-tiles"), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") { await c.put(req, r.clone()); trimTiles(c); }
  return r;
}
let trimming = false;
async function trimTiles(c) {
  if (trimming) return; trimming = true;
  try { const k = await c.keys(); if (k.length > 1500) for (const x of k.slice(0, k.length - 1200)) await c.delete(x); } catch (e) {}
  trimming = false;
}
async function photo(path) {
  const c = await caches.open("asie8-ph"), key = new Request("ph-cache/" + path), hit = await c.match(key);
  if (hit) return hit;
  let k = await conf();
  for (let i = 0; i < 25 && !(k && k.token); i++) { await sleep(120); k = await conf(); }
  if (!k || !k.token) return new Response("", { status: 401 });
  const r = await fetch(`${k.url}/storage/v1/object/authenticated/photos/${path}`, { headers: { Authorization: "Bearer " + k.token, apikey: k.anon } });
  if (r.ok) await c.put(key, r.clone());
  return r;
}

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (x) { d = { title: "Asie 2027", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Asie 2027", Object.assign({ body: d.body || "", icon: "icon-192.png", badge: "badge-96.png", tag: d.tag || "asie", renotify: true, data: { url: d.url || "./" } }, d.image ? { image: d.image } : {})));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { c.postMessage({ t: "open" }); if ("focus" in c) return c.focus(); }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || "./");
  })());
});
