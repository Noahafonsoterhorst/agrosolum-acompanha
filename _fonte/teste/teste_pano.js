// Como rodar (na raiz do repositório):
//   python3 -m http.server 8765 &   (serve o app)
//   NODE_PATH=$(npm root -g) node _fonte/teste/teste_pano.js
// O Supabase é simulado; nenhum dado real é tocado.
// Pano único e doenças separadas (soja): contagem, GPS, N/A, extras, edição de visita nova e antiga, cópia e milho sem mudança.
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
  if (u.pathname.startsWith("/storage/v1/")) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ Key: "k", path: "k", Id: "1" }) });
  if (u.pathname === "/rest/v1/acomp_docs") {
    if (m === "GET") { const gt = (u.searchParams.get("updated_at") || "gt.1970").slice(3); const rows = banco.filter(r => r.updated_at > gt).sort((a, b) => a.updated_at.localeCompare(b.updated_at)); return route.fulfill({ status: 200, headers: h, body: JSON.stringify(rows) }); }
    if (m === "POST") { const body = JSON.parse(req.postData()); for (const r of [].concat(body)) { const i = banco.findIndex(x => x.colecao === r.colecao && x.id === r.id); const row = { ...r, updated_at: new Date(++relogio).toISOString() }; if (i >= 0) banco[i] = row; else banco.push(row); } return route.fulfill({ status: 201, headers: h, body: "" }); }
    if (m === "PATCH") return route.fulfill({ status: 204, headers: h, body: "" });
  }
  return route.fulfill({ status: 404, headers: h, body: "{}" });
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 400, height: 820 }, geolocation: { longitude: -47.43, latitude: -15.15 }, permissions: ["geolocation"] });
  await ctx.route(SB + "/**", mock);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage();
  const erros = []; p.on("pageerror", e => erros.push(e.message)); p.on("console", m => { if (m.type() === "error") erros.push(m.text()) });
  await p.goto("http://localhost:8765/");
  await p.fill("#l-email", user.email); await p.fill("#l-senha", "segredo1"); await p.click("#l-entrar");
  await p.waitForSelector("text=Talhões acompanhados", { timeout: 10000 }).catch(() => {});
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
  const dir = process.env.TELAS || require("os").tmpdir(); let falhas = 0;
  const ok = (n, c, x) => { if (!c) falhas++; console.log((c ? "ok   " : "FALHA"), n, c ? "" : JSON.stringify(x)) };
  p.on("dialog", d => d.accept());
  const cad = async (nome, cultura) => { await p.click("#nav-cadastro"); await p.fill("#t-produtor", "Produtor Teste"); await p.fill("#t-fazenda", "Faz. Teste"); await p.fill("#t-nome", nome); await p.fill("#t-area", "50"); await p.selectOption("#t-cultura", cultura); await p.fill("#t-semeadura", "2026-10-20"); await p.click("#t-save"); await p.waitForTimeout(700) };
  await cad("SOJA 1", "Soja"); await cad("SOJA 2", "Soja"); await cad("MILHO 1", "Milho");
  const abre = (nome, est) => p.evaluate(([n, e]) => { startDraft(allTalhoes().find(x => x.nome === n).id); draft.estadio = e; view = "visita"; render() }, [nome, est]);
  const mais = async (praga, n) => { for (let i = 0; i < n; i++) await p.click(`.pn[data-pk="${praga}"] [data-pn-d="1"]`) };
  const grau = (d, g) => p.click(`.dz[data-dk="d:${d}"] [data-g="${g}"]`);
  const salva = async () => { await p.click("#v-save"); await p.waitForTimeout(700); return p.evaluate(() => JSON.parse(JSON.stringify(allVisitas().find(x => x.id === viewVisita)))) };
  const item = (v, n) => v.itens.find(i => i.item === n) || {};
  await ctx.setOffline(true); semSinal = true;
  // 1. visita nova, sem sinal: 3 panos, o último não contado
  await abre("SOJA 1", "R3–R4");
  await mais("Percevejos/m", 3); await mais("Lagartas grandes/m", 2); await p.click(".gps"); await p.waitForTimeout(400);
  await p.locator("#pano-box").screenshot({ path: dir + "/pano.png" });
  await p.click('[data-pn="prox"]'); await p.click('[data-pn="prox"]'); // pano 2 vazio = zeros
  await p.fill('.pn[data-pk="Percevejos/m"] .pv', "3"); await p.click('[data-pn="prox"]');
  await p.click(".mais summary"); await p.fill("#pn-novo", "vaquinhas"); await p.click('[data-pn="add"]');
  await grau("Ferrugem-asiática", "Pouco"); await grau("Mancha-alvo", "Pouco"); await p.fill('.dz[data-dk="d:Mancha-alvo"] .d-obs', "baixeiro");
  await p.selectOption("#dz-add", "Oídio"); await grau("Oídio", "N/A");
  await p.click(".mais summary"); await p.click('[data-pn="folha"]'); await p.fill('[data-k="f:tripes"] .i-res', "4 6");
  await p.locator("#dz-box").screenshot({ path: dir + "/doencas.png" });
  let v = await salva();
  ok("percevejos: 3 panos com zero no meio", item(v, "Percevejos/m").resultado === "3; 0; 3" && item(v, "Percevejos/m").media === 2 && item(v, "Percevejos/m").situacao === "Vermelho", item(v, "Percevejos/m"));
  ok("lagartas completadas com zero", item(v, "Lagartas grandes/m").resultado === "2; 0; 0" && item(v, "Lagartas grandes/m").situacao === "Verde", item(v, "Lagartas grandes/m"));
  ok("tripes não marcado = 0", item(v, "Tripes/m").resultado === "0; 0; 0" && item(v, "Tripes/m").situacao === "Verde", item(v, "Tripes/m"));
  ok("praga extra gravada", item(v, "Vaquinhas/m").extra === true, v.itens.map(i => i.item));
  ok("tripes na folha: média sem cor", item(v, "Tripes na folha (por folíolo)").media === 5 && item(v, "Tripes na folha (por folíolo)").situacao === "N/A", item(v, "Tripes na folha (por folíolo)"));
  ok("ferrugem pouco = vermelho", item(v, "Ferrugem-asiática").situacao === "Vermelho", item(v, "Ferrugem-asiática"));
  ok("mancha-alvo pouco = amarelo + obs", item(v, "Mancha-alvo").situacao === "Amarelo" && item(v, "Mancha-alvo").obs === "baixeiro", item(v, "Mancha-alvo"));
  ok("mofo-branco sem toque = 0 verde", item(v, "Mofo-branco").resultado === "0" && item(v, "Mofo-branco").situacao === "Verde", item(v, "Mofo-branco"));
  ok("oídio N/A continua N/A", item(v, "Oídio").situacao === "N/A" && !item(v, "Oídio").resultado, item(v, "Oídio"));
  ok("GPS só no pano 1", v.pontos.length === 1 && !!v.pontos[0], v.pontos);
  const txt = await p.textContent("#r-text"); console.log(txt.split("\n").filter(x => /Não encontrado|Percevejos|Ferrugem|Tripes/.test(x)).join("\n"));
  await p.evaluate(() => { window.print = () => {} }); await p.click("#r-pdf"); await p.waitForTimeout(500);
  ok("PDF com os itens novos", (await p.evaluate(() => $("#print").innerHTML)).includes("Mancha-alvo"));
  // 2. editar sem mexer: nada muda
  await p.click("#r-edit"); await p.waitForTimeout(300); const v2 = await salva();
  ok("editar e salvar não altera os itens", JSON.stringify(v2.itens) === JSON.stringify(v.itens), [v.itens, v2.itens].map(a => a.map(i => i.item + "=" + i.resultado + "/" + i.situacao + "/" + i.media)));
  // 3. apagar o pano 2 na edição
  await p.click("#r-edit"); await p.waitForTimeout(300); await p.click('[data-pn-ir="1"]'); await p.click(".mais summary"); await p.click('[data-pn="del"]'); const v3 = await salva();
  ok("apagar pano 2", item(v3, "Percevejos/m").resultado === "3; 3" && v3.pontos.length === 1, item(v3, "Percevejos/m"));
  // 4. visita antiga: abre no formulário antigo e não perde nada
  await p.evaluate(async () => { const t = allTalhoes().find(x => x.nome === "SOJA 2"); const it = P.Soja.estadios["R3–R4"].map(x => ({ pilar: x[0], item: x[1], nivel: x[3], resultado: "0", media: x[4] ? 0 : null, situacao: "Verde", obs: "" })); it[0].resultado = "1; 2"; it[0].media = 1.5; it[0].situacao = "Amarelo"; it[3].resultado = "oídio fraco"; it[3].situacao = "Amarelo";
    await filaPut({ qid: "q-antiga", tipo: "visita", id: "v-antiga", dados: { talhaoId: t.id, data: "2026-12-18", estadio: "R3–R4", itens: it, pontos: [], fotos: [], cultura: "Soja", criado: "2026-12-18T10:00:00Z" }, blobs: [], geo: [], enviadas: 0, criado: "2026-12-18T10:00:00Z" }); await loadFila(); viewVisita = "v-antiga"; view = "relatorio"; render() });
  await p.click("#r-edit"); await p.waitForTimeout(300);
  ok("antiga abre no formulário antigo", await p.locator("#pano-box").count() === 0 && await p.locator(".i-pano").count() === 3);
  const va = await salva(); ok("antiga preserva doença e percevejos", va.itens.some(i => i.resultado === "oídio fraco") && va.itens.some(i => i.resultado === "1; 2"), va.itens);
  // 5. copiar a antiga para outro talhão usa o formulário novo
  await p.evaluate(() => { const o = allVisitas().find(x => x.id === "v-antiga"); draftFromVisit(o, allTalhoes().find(x => x.nome === "SOJA 1").id); view = "visita"; render() });
  ok("cópia leva percevejos e avisa das doenças", (await p.textContent("#pn-n")).startsWith("2 pano") && (await p.textContent("#dz-box")).includes("oídio fraco"));
  const vc = await salva(); ok("cópia gravada", item(vc, "Percevejos/m").resultado === "1; 2", item(vc, "Percevejos/m"));
  const ser = await p.evaluate(() => Object.keys(series(allTalhoes().find(x => x.nome === "SOJA 2")))); ok("gráfico junta o nome antigo", ser.includes("Percevejos/m") && !ser.some(x => /ninfas/.test(x)), ser);
  // 6. não fiz o pano; trocar de fase mantém os panos
  await abre("SOJA 2", "R1–R2"); await p.click(".mais summary"); await p.click('[data-pn="nao"]'); const vn = await salva();
  ok("não fiz o pano = N/A", vn.itens.filter(i => i.pano).every(i => i.situacao === "N/A" && !i.resultado), vn.itens.filter(i => i.pano));
  await p.click("#r-edit"); await p.waitForTimeout(300); ok("editar mantém não feito", (await p.textContent("#pano-box")).includes("não feito"));
  await abre("SOJA 2", "R1–R2"); await mais("Percevejos/m", 2); await p.click('[data-est="R3–R4"]'); await p.waitForTimeout(200); const vt = await salva();
  ok("troca de fase mantém contagem e muda o nível", item(vt, "Percevejos/m").resultado === "2" && item(vt, "Percevejos/m").situacao === "Vermelho", item(vt, "Percevejos/m"));
  // 7. nada marcado; semeadura e milho
  await abre("SOJA 2", "V4–V6"); const vz = await salva(); ok("nada marcado = 0 verde", vz.itens.filter(i => i.pano || i.doenca).every(i => i.resultado === "0" && i.situacao === "Verde"), vz.itens);
  for (const e of await p.evaluate(() => Object.keys(P.Soja.estadios))) { await abre("SOJA 2", e); if (await p.locator("#v-save").count() !== 1) ok("abre " + e, false) }
  await abre("MILHO 1", "V8–V12").catch(() => {}); ok("milho sem pano único", await p.locator("#pano-box,#dz-box").count() === 0);
  const larg = async () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); await abre("SOJA 1", "Vn–R1"); await p.setViewportSize({ width: 340, height: 700 }); ok("cabe em 340 px", await larg());
  // 7b. toque duplo em Salvar, com fotos (o carimbo demora): uma visita só
  await p.setViewportSize({ width: 400, height: 820 }); await abre("SOJA 1", "R1–R2");
  await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; c.getContext("2d").fillRect(0, 0, 900, 900); const bl = await new Promise(r => c.toBlob(r, "image/jpeg")); for (let i = 0; i < 3; i++) draft.fotos.push({ blob: bl, orig: bl, url: URL.createObjectURL(bl), quando: Date.now(), semGeo: true }) });
  const antes = await p.evaluate(() => allVisitas().length);
  const travou = await p.evaluate(() => { const s = document.querySelector("#v-save"); s.click(); const t = s.disabled; s.disabled = false; s.click(); saveVisita(); return t });
  await p.waitForFunction(() => draft === null, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500); // a sobra de tempo deixa aparecer a visita repetida
  ok("Salvar trava no primeiro toque", travou, travou);
  ok("toque duplo grava uma visita só", await p.evaluate(() => allVisitas().length) === antes + 1, [antes, await p.evaluate(() => allVisitas().length)]);
  ok("a visita guarda as 3 fotos", await p.evaluate(() => fila.filter(q => q.id === viewVisita).map(q => q.blobs.length).join()) === "3");
  // falha ao guardar: o botão volta e dá para salvar de novo
  await abre("SOJA 1", "R1–R2"); await p.evaluate(() => { window._fp = filaPut; filaPut = async () => false }); await p.click("#v-save"); await p.waitForTimeout(400);
  ok("falha libera o botão", await p.locator("#v-save").isEnabled() && (await p.textContent("#v-save")) === "Salvar visita");
  await p.evaluate(() => { filaPut = window._fp }); await salva(); ok("salva na segunda tentativa", await p.evaluate(() => allVisitas().length) === antes + 2);
  // 8. volta o sinal
  await ctx.setOffline(false); semSinal = false; await p.evaluate(() => window.dispatchEvent(new Event("online"))); await p.waitForTimeout(3000);
  ok("tudo enviado", (await p.evaluate(() => fila.length)) === 0 && banco.filter(r => r.colecao === "visitas").length >= 6, banco.length);
  const er = erros.filter(e => !/fonts|ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/i.test(e)); ok("sem erros no console", !er.length, er);
  console.log(falhas ? falhas + " FALHA(S)" : "TUDO CERTO"); await b.close(); process.exit(falhas ? 1 : 0);
})();
