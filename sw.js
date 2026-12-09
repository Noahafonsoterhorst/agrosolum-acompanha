/* Service worker do AgroSolum Acompanha: guarda o app no celular para abrir sem sinal. */
const VERSAO = "acomp-5eab46c3dd";
const APP = ["./", "./index.html", "./painel.html", "./icons/logo-agrosolum.png", "./vendor/supabase.js", "./agrofit.json", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("acomp-") && k !== VERSAO && k !== "acomp-extra").map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function comTempo(p, ms) { return Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("tempo")), ms))]); }

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Telas (app e painel do cliente): tenta a rede (versão nova) por até 4 s; sem sinal, usa a cópia guardada
  // da MESMA tela (o painel não pode ocupar o lugar do app na cópia).
  if (req.mode === "navigate") {
    const pagina = url.pathname.endsWith("/painel.html") ? "./painel.html" : "./index.html";
    e.respondWith((async () => {
      const c = await caches.open(VERSAO);
      try { const r = await comTempo(fetch(req), 4000); if (r.ok) c.put(pagina, r.clone()); return r; }
      catch { return (await c.match(pagina)) || (pagina === "./index.html" ? await c.match("./") : null) || Response.error(); }
    })());
    return;
  }
  // Arquivos do próprio app: cópia guardada primeiro, atualiza em segundo plano.
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(VERSAO);
      const hit = await c.match(req, { ignoreSearch: true });
      const rede = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      return hit || (await rede) || Response.error();
    })());
    return;
  }
  // Fontes e fotos (links assinados do Supabase Storage): guarda depois de ver uma vez.
  const foto = url.pathname.includes("/storage/v1/object/sign/");
  if (url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com") || foto) {
    e.respondWith((async () => {
      const c = await caches.open("acomp-extra");
      const hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }
      catch { return Response.error(); }
    })());
  }
  // Banco e login (Supabase): sempre pela rede; o app trata a falta de sinal.
});
