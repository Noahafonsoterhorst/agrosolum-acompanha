// Como rodar (na raiz do repositório, com o servidor do teste.js ligado):
//   NODE_PATH=$(npm root -g) node _fonte/teste/teste_painel.js [pasta-dos-prints]
// Teste do painel do cliente com o Supabase simulado: liberar cliente, convite, prévia,
// cliente vê só o produtor dele, painel sem sinal, app continua sendo o app, remover acesso.
const { chromium } = require("playwright");
const SB = "https://muopepheczipdhyaqggz.supabase.co";
const banco = []; const clientes = []; let relogio = Date.now(); let semSinal = false;
const agro = { id: "11111111-1111-1111-1111-111111111111", email: "agro@agrosolum.com", aud: "authenticated", role: "authenticated" };
const cli = { id: "22222222-2222-2222-2222-222222222222", email: "cliente@exemplo.com", aud: "authenticated", role: "authenticated" };
const norm = x => String(x || "").trim().toLowerCase().replace(/\s+/g, " ");
function token(u) { const now = Math.floor(Date.now() / 1000); return { access_token: "tok-" + u.id, token_type: "bearer", expires_in: 86400, expires_at: now + 86400, refresh_token: "ref-" + u.id, user: u }; }
const quem = req => (req.headers()["authorization"] || "").includes(cli.id) ? cli : agro;
async function mock(route) {
  if (semSinal) return route.abort("internetdisconnected");
  const req = route.request(); const u = new URL(req.url()); const m = req.method();
  const h = { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (m === "OPTIONS") return route.fulfill({ status: 200, headers: h });
  const ok = b => route.fulfill({ status: 200, headers: h, body: JSON.stringify(b) });
  const proibido = () => route.fulfill({ status: 403, headers: h, body: JSON.stringify({ code: "42501", message: "sem permissão" }) });
  if (u.pathname === "/auth/v1/token") { const b = JSON.parse(req.postData() || "{}"); return ok(token(b.email === cli.email ? cli : agro)); }
  if (u.pathname === "/auth/v1/user") return ok(quem(req));
  if (u.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: h, body: "" });
  const eu = quem(req); const agronomo = eu === agro;
  if (u.pathname === "/rest/v1/acomp_docs") {
    if (!agronomo) return ok([]);
    if (m === "GET") { const gt = (u.searchParams.get("updated_at") || "gt.1970").slice(3); return ok(banco.filter(r => r.updated_at > gt).sort((a, b) => a.updated_at.localeCompare(b.updated_at))); }
    if (m === "POST") { for (const r of [].concat(JSON.parse(req.postData()))) { const i = banco.findIndex(x => x.colecao === r.colecao && x.id === r.id); const row = { ...r, updated_at: new Date(++relogio).toISOString() }; if (i >= 0) banco[i] = row; else banco.push(row); } return route.fulfill({ status: 201, headers: h, body: "" }); }
  }
  const body = JSON.parse(req.postData() || "{}");
  if (u.pathname === "/rest/v1/rpc/acomp_clientes_listar") return agronomo ? ok(clientes) : proibido();
  if (u.pathname === "/rest/v1/rpc/acomp_cliente_salvar") { if (!agronomo) return proibido(); if (!clientes.some(c => c.email === body.p_email && c.produtor === body.p_produtor)) clientes.push({ email: body.p_email, produtor: body.p_produtor, criado: new Date().toISOString() }); return route.fulfill({ status: 204, headers: h, body: "" }); }
  if (u.pathname === "/rest/v1/rpc/acomp_cliente_remover") { if (!agronomo) return proibido(); const i = clientes.findIndex(c => c.email === body.p_email && c.produtor === body.p_produtor); if (i >= 0) clientes.splice(i, 1); return route.fulfill({ status: 204, headers: h, body: "" }); }
  if (u.pathname === "/rest/v1/rpc/acomp_painel") {
    if (body.p_produtor && !agronomo) return proibido();
    const prods = body.p_produtor ? [norm(body.p_produtor)] : clientes.filter(c => c.email === eu.email).map(c => norm(c.produtor));
    const ts = banco.filter(r => r.colecao === "talhoes" && !r.deleted && prods.includes(norm(r.dados.produtor)));
    const ids = ts.map(r => r.id); const de = c => banco.filter(r => r.colecao === c && !r.deleted && ids.includes(r.dados.talhaoId)).map(r => ({ ...r.dados, id: r.id }));
    return ok({ gerado: new Date().toISOString(), produtores: [...new Set(ts.map(r => r.dados.produtor))], talhoes: ts.map(r => { const d = { ...r.dados, id: r.id }; delete d.perimetro; return d }), visitas: de("visitas"), aplicacoes: de("aplicacoes") });
  }
  return route.fulfill({ status: 404, headers: h, body: "{}" });
}
const limpa = e => e.filter(x => !/fonts|ERR_INTERNET_DISCONNECTED|Failed to fetch|net::|status of 40[34]/i.test(x));
async function novo(b, nome, erros) {
  const ctx = await b.newContext({ viewport: { width: 400, height: 820 } });
  await ctx.addInitScript(() => { try { delete Navigator.prototype.share; delete Navigator.prototype.canShare } catch {} });
  await ctx.route(SB + "/**", mock); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:8765" });
  const p = await ctx.newPage(); p.on("pageerror", e => erros.push(nome + ": " + e.message)); p.on("console", m => { if (m.type() === "error") erros.push(nome + ": " + m.text()) });
  return { ctx, p };
}
(async () => {
  const dir = process.argv[2] || require("os").tmpdir(); const erros = [];
  const b = await chromium.launch();
  // ---- agrônomo no app
  const A = await novo(b, "app", erros); const p = A.p;
  await p.goto("http://localhost:8765/");
  await p.fill("#l-email", agro.email); await p.fill("#l-senha", "segredo1"); await p.click("#l-entrar");
  await p.waitForSelector("text=Talhões acompanhados", { timeout: 10000 });
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
  for (const [prod, nome] of [["Produtor Teste", "TLH 01"], ["Outro Produtor", "TLH 99"]]) {
    await p.click("#nav-cadastro");
    await p.fill("#t-produtor", prod); await p.fill("#t-fazenda", "Faz. Teste"); await p.fill("#t-nome", nome); await p.fill("#t-area", "50");
    await p.fill("#t-semeadura", "2026-10-20"); await p.click("#t-save"); await p.waitForTimeout(1200);
  }
  await p.click("#nav-visita"); await p.waitForTimeout(300);
  await p.evaluate(() => { const t = allTalhoes().find(x => x.nome === "TLH 01"); startDraft(t.id); go("visita") }); await p.waitForTimeout(300);
  await p.click('[data-est="V1–V3"]'); await p.waitForTimeout(300);
  await p.locator(".i-res").first().fill("0 0,5 1 0,5"); await p.fill("#v-rec", "Reavaliar em 7 dias."); await p.click("#v-save"); await p.waitForTimeout(1500);
  console.log("banco:", banco.map(r => r.colecao + "/" + (r.dados.nome || r.dados.estadio)));
  await p.click("#nav-talhoes"); await p.waitForTimeout(300);
  await p.click("text=Clientes do painel"); await p.waitForTimeout(800);
  console.log("opções de produtor:", await p.$$eval("#cli-p option", o => o.map(x => x.textContent)));
  await p.selectOption("#cli-p", "Produtor Teste"); await p.fill("#cli-e", "Cliente@Exemplo.com"); await p.click("#cli-s"); await p.waitForTimeout(1000);
  console.log("clientes no banco:", JSON.stringify(clientes));
  console.log("lista na tela:", (await p.textContent("main")).includes("cliente@exemplo.com"));
  await p.click("[data-cli-conv='0']"); await p.waitForTimeout(300);
  console.log("convite:", JSON.stringify(await p.evaluate(() => navigator.clipboard.readText())));
  await p.screenshot({ path: dir + "/app-clientes.png", fullPage: true });
  // prévia (mesma sessão)
  const [prev] = await Promise.all([A.ctx.waitForEvent("page"), p.click("[data-cli-ver='0']")]);
  prev.on("pageerror", e => erros.push("previa: " + e.message));
  await prev.waitForSelector(".talhao", { timeout: 10000 }).catch(() => {});
  console.log("prévia:", (await prev.textContent("main")).replace(/\s+/g, " ").slice(0, 140));
  await prev.close();
  // o app continua sendo o app sem sinal depois de abrir o painel
  await A.ctx.setOffline(true); semSinal = true; await p.goto("http://localhost:8765/#talhoes"); await p.waitForTimeout(1500);
  console.log("app sem sinal após abrir painel:", await p.locator("#nav-rota").count() === 1, "| clientes sem sinal:", await (async () => { await p.evaluate(() => go("clientes")); await p.waitForTimeout(500); return (await p.textContent("main")).includes("Sem sinal") })());
  await A.ctx.setOffline(false); semSinal = false;
  // ---- cliente no painel
  const C = await novo(b, "painel", erros); const q = C.p;
  await q.goto("http://localhost:8765/painel.html");
  await q.fill("#em", cli.email); await q.fill("#se", "senha123"); await q.click("#ent");
  await q.waitForSelector(".talhao", { timeout: 10000 }).catch(() => {});
  const nomes = await q.$$eval(".talhao .nome", e => e.map(x => x.textContent));
  console.log("cliente vê:", nomes, "| quem:", await q.textContent("#quem"));
  await q.screenshot({ path: dir + "/painel-lista.png", fullPage: true });
  await q.click(".talhao"); await q.waitForTimeout(500);
  const det = (await q.textContent("main")).replace(/\s+/g, " ");
  console.log("detalhe:", det.includes("V1–V3"), det.includes("Reavaliar em 7 dias."), det.slice(0, 160));
  await q.screenshot({ path: dir + "/painel-detalhe.png", fullPage: true });
  await q.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
  await C.ctx.setOffline(true); semSinal = true; await q.reload(); await q.waitForTimeout(1500);
  console.log("painel sem sinal:", (await q.textContent("main")).replace(/\s+/g, " ").slice(0, 120));
  await C.ctx.setOffline(false); semSinal = false;
  // cliente tentando ver outro produtor ou a lista: recusado pelo banco
  const tent = await q.evaluate(async () => { const a = await SB.rpc("acomp_painel", { p_produtor: "Outro Produtor" }); const l = await SB.rpc("acomp_clientes_listar"); return [!!a.error, !!l.error] });
  console.log("cliente recusado (prévia, lista):", tent);
  // remover acesso
  A.p.on("dialog", d => d.accept());
  await A.p.goto("http://localhost:8765/#talhoes"); await A.p.waitForTimeout(800); await A.p.click("text=Clientes do painel"); await A.p.waitForTimeout(800);
  await A.p.click("[data-cli-rem='0']"); await A.p.waitForTimeout(800);
  console.log("após remover:", clientes.length, (await A.p.textContent("main")).includes("Nenhum cliente com acesso"));
  await q.reload(); await q.waitForTimeout(1500);
  console.log("cliente após remoção:", (await q.textContent("main")).replace(/\s+/g, " ").slice(0, 80));
  console.log("erros:", limpa(erros));
  await b.close();
})();
