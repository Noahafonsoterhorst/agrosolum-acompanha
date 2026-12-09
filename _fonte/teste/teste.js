// Como rodar (na raiz do repositório):
//   python3 -m http.server 8765 &   (serve o app)
//   NODE_PATH=$(npm root -g) node _fonte/teste/teste.js
// O Supabase é simulado; nenhum dado real é tocado.
// Teste de ponta a ponta com o Supabase simulado: login, cadastro, visita sem sinal, reabrir sem sinal, sincronizar.
const { chromium } = require("playwright");
const SB = "https://muopepheczipdhyaqggz.supabase.co";
const banco = []; let relogio = Date.now(); let semSinal = false;
const user = { id: "11111111-1111-1111-1111-111111111111", email: "teste@agrosolum.com", aud: "authenticated", role: "authenticated" };
function token() { const now = Math.floor(Date.now() / 1000); return { access_token: "tok", token_type: "bearer", expires_in: 3600 * 24, expires_at: now + 3600 * 24, refresh_token: "ref", user }; }
async function mock(route) {
  if (semSinal) return route.abort("internetdisconnected");
  const req = route.request(); const u = new URL(req.url()); const m = req.method();
  if (m === "OPTIONS") return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
  const h = { "content-type": "application/json", "access-control-allow-origin": "*" };
  if (u.pathname === "/auth/v1/token") return route.fulfill({ status: 200, headers: h, body: JSON.stringify(token()) });
  if (u.pathname === "/auth/v1/user") return route.fulfill({ status: 200, headers: h, body: JSON.stringify(user) });
  if (u.pathname === "/rest/v1/acomp_docs") {
    if (m === "GET") { const gt = (u.searchParams.get("updated_at") || "gt.1970").slice(3); const rows = banco.filter(r => r.updated_at > gt).sort((a, b) => a.updated_at.localeCompare(b.updated_at)); return route.fulfill({ status: 200, headers: h, body: JSON.stringify(rows) }); }
    if (m === "POST") { const body = JSON.parse(req.postData()); for (const r of [].concat(body)) { const i = banco.findIndex(x => x.colecao === r.colecao && x.id === r.id); const row = { ...r, updated_at: new Date(++relogio).toISOString() }; if (i >= 0) banco[i] = row; else banco.push(row); } return route.fulfill({ status: 201, headers: h, body: "" }); }
    if (m === "PATCH") return route.fulfill({ status: 204, headers: h, body: "" });
  }
  return route.fulfill({ status: 404, headers: h, body: "{}" });
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 400, height: 820 } });
  await ctx.route(SB + "/**", mock);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage();
  const erros = []; p.on("pageerror", e => erros.push(e.message)); p.on("console", m => { if (m.type() === "error") erros.push(m.text()) });
  await p.goto("http://localhost:8765/");
  await p.fill("#l-email", user.email); await p.fill("#l-senha", "segredo1"); await p.click("#l-entrar");
  await p.waitForSelector("text=Talhões acompanhados", { timeout: 10000 }).catch(() => {});
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
  // cadastrar talhão com sinal
  await p.click("#nav-cadastro");
  await p.fill("#t-produtor", "Produtor Teste"); await p.fill("#t-fazenda", "Faz. Teste"); await p.fill("#t-nome", "TLH 01"); await p.fill("#t-area", "50");
  await p.fill("#t-semeadura", "2026-10-20"); await p.click("#t-save");
  await p.waitForTimeout(1500);
  console.log("no banco após cadastro:", banco.map(r => r.colecao + "/" + r.dados.nome));
  // sem sinal: reabrir o app do zero
  await ctx.setOffline(true); semSinal = true;
  await p.reload(); await p.waitForTimeout(1500);
  console.log("abre sem sinal:", await p.locator("text=TLH 01").count() > 0, "| rede:", await p.textContent("#net"));
  // visita sem sinal
  await p.click("#nav-visita"); await p.waitForTimeout(300);
  await p.click('[data-est="V1–V3"]'); await p.waitForTimeout(300);
  const res = p.locator(".i-res").first(); await res.fill("0 0,5 1 0,5"); await p.waitForTimeout(200);
  await p.click("#v-save"); await p.waitForTimeout(800);
  console.log("banco durante sem sinal:", banco.length); console.log("fila sem sinal:", (await p.textContent("#sync")).trim().slice(0, 60));
  await p.screenshot({ path: "/tmp/acomp-offline.png", fullPage: false });
  // fechar e reabrir ainda sem sinal: a visita continua na fila
  await p.reload(); await p.waitForTimeout(1500);
  console.log("após reabrir sem sinal:", (await p.textContent("#sync")).trim().slice(0, 60));
  // volta o sinal
  await ctx.setOffline(false); semSinal = false; await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForTimeout(3000);
  console.log("no banco após sinal:", banco.map(r => r.colecao + "/" + (r.dados.nome || r.dados.estadio)));
  console.log("aviso:", (await p.textContent("#sync")).trim().slice(0, 40));
  await p.screenshot({ path: "/tmp/acomp-online.png" });
  console.log("erros:", erros.filter(e => !/fonts|ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/i.test(e)));
  await b.close();
})();
