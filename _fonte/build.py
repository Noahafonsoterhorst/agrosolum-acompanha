"""Gera dist/ (app instalável) a partir do app do Claude (src/original.html) + dados.js + inicio.js."""
import pathlib, re, shutil, json, hashlib
R = pathlib.Path(__file__).parent
s = (R / "src/original.html").read_text(encoding="utf-8")
dados = (R / "src/dados.js").read_text(encoding="utf-8")
inicio = (R / "src/inicio.js").read_text(encoding="utf-8")

def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, (c, a[:90])
    s = s.replace(a, b)

# cabeçalho: tirar o esqueleto do Claude e montar o <head> do app instalável
i = s.index("<title>AgroSolum Acompanha</title>")
j = s.index("<style>", i)
s = s[j:]
head = """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>AgroSolum Acompanha</title>
<meta name="theme-color" content="#2f6b3a">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap">
<style>:root{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}
body.sem-login nav,body.sem-login #fab{display:none!important}
.login{max-width:420px;margin:24px auto}.grid1{display:flex;flex-direction:column;gap:10px}
</style>
"""
s = head + s
rep("</style>\n\n<header", "</style>\n</head><body>\n<header")

# scripts: biblioteca do Supabase local (funciona sem sinal) + camada de dados
rep("<script>\n/* ===== Protocolo", '<script src="vendor/supabase.js"></script>\n<script>\n/* ===== Protocolo')

# início: troca o bloco que usava o banco do Claude
a = s.index("/* ===== Início ===== */"); b = s.rindex("</script>")
s = s[:a] + dados + "\n" + inicio + "\n" + s[b:] + "\n</body></html>\n"

# textos que citavam o Claude
rep("Abra o app com internet e conectado à sua conta do Claude para carregar os talhões.", "Abra o app com internet uma vez para carregar os talhões.")
rep("Para anexar fotos, abra o app com uma conta que tenha permissão de edição.", "As fotos sobem quando houver sinal.", 0) if "Para anexar fotos" not in s else None
# a fila agora fica guardada mesmo com o app fechado
rep('<b>${n} ${n===1?"registro aguardando":"registros aguardando"} envio.</b> Não feche o app até enviar.', '<b>${n} ${n===1?"registro aguardando":"registros aguardando"} envio.</b> Fica guardado no celular até haver sinal.')
rep('window.addEventListener("beforeunload",e=>{if(fila.length){e.preventDefault();e.returnValue=""}});\n', "")

# satélite: fica no Claude nesta versão

# GPS nos pontos de amostragem
a = s.index("function vPontosVisita(t){"); b = s.index("/* ===== Satélite")
s = s[:a] + r'''function vPontosVisita(t){
  const per=perimDe(t);const pts=draft.pontos||[];const n=pts.length;const ult=pts[n-1];
  const gps=`<button class="btn" type="button" id="pt-gps">Marcar ponto pelo GPS</button>`;
  const ctr=`<div class="row"><span class="small"><b>${n}</b> ponto(s) marcado(s)${ult?.prec?` · último com precisão de ${Math.round(ult.prec)} m`:""}</span>${n?`<button class="btn ghost" id="pt-undo" style="padding:6px 10px;font-size:.9rem">Desfazer último</button><button class="btn ghost" id="pt-clear" style="padding:6px 10px;font-size:.9rem">Limpar</button>`:""}</div>`;
  if(!per)return `<div class="small muted">Em cada ponto de amostragem, toque em Marcar ponto pelo GPS, na ordem da amostragem. Com o perímetro do talhão carregado, os pontos também aparecem no croqui.</div><div class="row">${gps}</div>${ctr}`;
  return `<div class="small muted">Em cada ponto, toque em Marcar ponto pelo GPS (ou toque no croqui). O ponto 1 corresponde ao primeiro valor digitado em cada item, o ponto 2 ao segundo, e assim por diante.</div>
  <div class="row">${gps}</div>
  ${croquiSVG(per,pts,{id:"croqui-visita"})}
  ${ctr}`;
}
function bindCroqui(){
  if(!draft||!$("#pontos-box"))return;const t=T(draft.talhaoId);const per=perimDe(t);
  const redraw=()=>{$("#pontos-box").innerHTML=vPontosVisita(t);bindCroqui()};
  const svg=$("#croqui-visita");
  if(svg&&per)svg.onclick=e=>{const r=svg.getBoundingClientRect();const vb=svg.viewBox.baseVal;const x=(e.clientX-r.left)*vb.width/r.width,y=(e.clientY-r.top)*vb.height/r.height;
    const [lon,lat]=proj(per).from(x,y);if(!dentro([lon,lat],per.rings)){toast("Ponto fora do perímetro. Toque dentro do talhão.");return}
    (draft.pontos=draft.pontos||[]).push({x:+lon.toFixed(6),y:+lat.toFixed(6)});redraw()};
  const g=$("#pt-gps");
  if(g)g.onclick=()=>{
    if(!navigator.geolocation){toast("Este aparelho não informa a localização.");return}
    g.disabled=true;g.textContent="Buscando o GPS…";
    navigator.geolocation.getCurrentPosition(p=>{
      const lon=p.coords.longitude,lat=p.coords.latitude;
      if(per&&!dentro([lon,lat],per.rings))toast("Você está fora do perímetro do talhão. O ponto foi marcado mesmo assim.");
      else if(p.coords.accuracy>30)toast(`Precisão baixa (${Math.round(p.coords.accuracy)} m). Se puder, espere alguns segundos e marque de novo.`);
      (draft.pontos=draft.pontos||[]).push({x:+lon.toFixed(6),y:+lat.toFixed(6),prec:Math.round(p.coords.accuracy)});redraw()
    },e=>{toast(e.code===1?"Permita o acesso à localização para o app nas configurações do celular.":"Não foi possível obter o GPS. Tente de novo a céu aberto.");redraw()},
    {enableHighAccuracy:true,timeout:25000,maximumAge:0});
  };
  const u=$("#pt-undo");if(u)u.onclick=()=>{draft.pontos.pop();redraw()};
  const c=$("#pt-clear");if(c)c.onclick=()=>{draft.pontos=[];redraw()};
}

''' + s[b:]

a = s.index("/* ===== Satélite"); b = s.index("/* ===== Rota do dia ===== */")
s = s[:a] + '/* ===== Satélite: fica no Claude nesta versão ===== */\nfunction vSatelite(t){return `<div class="empty small">A curva de NDVI/NDRE continua no Claude (ClaudIA Geo) nesta versão do app.</div>`}\nfunction carregarCurva(){}\n\n' + s[b:]
# o mapa de pontos do talhão também mostra pontos de GPS sem perímetro? (precisa do perímetro para desenhar)
assert "claude.use" not in s, "ainda há chamadas ao Claude"
assert "claude:viewport" not in s

D = R / "dist"
if D.exists(): shutil.rmtree(D)
(D / "vendor").mkdir(parents=True); (D / "icons").mkdir()
(D / "index.html").write_text(s, encoding="utf-8")
shutil.copy(R / "tmpnpm/node_modules/@supabase/supabase-js/dist/umd/supabase.js", D / "vendor/supabase.js")
shutil.copy(R / "agrofit.json", D / "agrofit.json")
for f in ["manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png"]:
    src = R / "pub" / f
    shutil.copy(src, D / ("icons/" + f if f.endswith(".png") else f))
# versão do cache = hash do conteúdo, para o app atualizar sozinho quando algo mudar
h = hashlib.sha256()
for p in sorted(D.rglob("*")):
    if p.is_file(): h.update(p.read_bytes())
sw = (R / "pub/sw.js").read_text(encoding="utf-8").replace("__VERSAO__", h.hexdigest()[:10])
(D / "sw.js").write_text(sw, encoding="utf-8")
(D / ".nojekyll").write_text("")
print("ok", sum(p.stat().st_size for p in D.rglob("*") if p.is_file()), "bytes; versão", h.hexdigest()[:10])
