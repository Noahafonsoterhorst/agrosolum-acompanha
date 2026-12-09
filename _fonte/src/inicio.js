/* ===== Início (versão instalável, com login) ===== */
refs=LS.get("refs",{}); srvApl=LS.get("apl",[]);
talhoes=LS.get("talhoes",[]); srvVisitas=LS.get("visitas",[]);
const h0=location.hash.slice(1); if(["rota","talhoes","visita","cadastro"].includes(h0)) view=h0; else if(getRota()) view="rota";
renderNet();

function telaLogin(msg){
  document.body.classList.add("sem-login");
  $("#app").innerHTML=`<div class="card login">
    <h2>Entrar</h2>
    <p class="small muted">Entre uma vez com internet. Depois disso o app abre e funciona sem sinal neste celular.</p>
    ${msg?`<div class="banner">${esc(msg)}</div>`:""}
    ${navigator.onLine?"":`<div class="banner">Sem sinal agora. O primeiro acesso precisa de internet.</div>`}
    <form id="f-login" class="grid1">
      <label>E-mail<input id="l-email" type="email" autocomplete="email" required></label>
      <label>Senha<input id="l-senha" type="password" autocomplete="current-password" minlength="6" required></label>
      <div class="row"><button class="btn" type="submit" id="l-entrar">Entrar</button><button class="btn ghost" type="button" id="l-criar">Criar conta</button></div>
    </form>
    <p class="small muted">O acesso é restrito: só os e-mails autorizados na AgroSolum veem e gravam dados.</p>
  </div>`;
  const em=$("#l-email"),se=$("#l-senha");
  $("#f-login").onsubmit=async e=>{e.preventDefault();$("#l-entrar").disabled=true;
    const {data,error}=await SB.auth.signInWithPassword({email:em.value.trim(),password:se.value});
    if(error){$("#l-entrar").disabled=false;telaLogin(/confirm/i.test(error.message)?"Confirme o e-mail pelo link que enviamos e tente de novo.":/fetch|network/i.test(error.message)?"Sem conexão. Tente de novo com sinal.":"E-mail ou senha incorretos.");$("#l-email").value=em.value;return}
    iniciar(data.user)};
  $("#l-criar").onclick=async()=>{
    if(!em.value.trim()||se.value.length<6){toast("Preencha o e-mail e uma senha com pelo menos 6 caracteres.");return}
    const {data,error}=await SB.auth.signUp({email:em.value.trim(),password:se.value,options:{emailRedirectTo:location.origin+location.pathname}});
    if(error){telaLogin(/registered/i.test(error.message)?"Esse e-mail já tem conta. Use Entrar.":"Não foi possível criar a conta: "+error.message);return}
    if(data.session)iniciar(data.user);else telaLogin("Conta criada. Abra o link de confirmação enviado para o seu e-mail e depois toque em Entrar.");
  };
}
let iniciado=false;
function iniciar(user){
  if(iniciado)return;iniciado=true;
  USER=user;db=dbLocal;assets=fotosNuvem;me={name:user.email};
  document.body.classList.remove("sem-login");
  $("#who").textContent=user.email;$("#who").title="Toque para sair da conta";$("#who").style.cursor="pointer";
  $("#who").onclick=()=>{if(fila.length){toast("Há registros aguardando envio. Envie antes de sair da conta.");return}
    $("#app").insertAdjacentHTML("afterbegin",`<div class="confirm" id="sair-box"><span>Sair da conta neste celular?</span><button class="btn danger" id="sair-sim">Sair</button><button class="btn ghost" id="sair-nao">Cancelar</button></div>`);
    $("#sair-nao").onclick=()=>$("#sair-box").remove();
    $("#sair-sim").onclick=async()=>{await SB.auth.signOut().catch(()=>{});await espelho.limpar();try{Object.keys(localStorage).filter(k=>k.startsWith("aa:")).forEach(k=>localStorage.removeItem(k))}catch{}location.reload()}};
  loadFila().then(render);
  agrofit().then(x=>{if(x&&(view==="aplicacao"))render()});
  db.collection("referencias").onSnapshot(s=>{const m={};for(const d of s.docs){const x=d.data();m[d.id]={url:x.url,fonte:x.fonte}}refs=m;LS.set("refs",refs)});
  db.collection("aplicacoes").onSnapshot(s=>{srvApl=s.docs.map(d=>({id:d.id,...d.data()}));LS.set("apl",srvApl);if(view==="detalhe"||view==="safra")render()});
  let gotT=false,gotV=false;
  const done=()=>{if(gotT&&gotV){const first=!loaded;loaded=true;dbFailed=false;cacheSave();if(first)sync();if(view!=="visita"&&view!=="cadastro"&&view!=="aplicacao")render()}};
  db.collection("talhoes").onSnapshot(s=>{talhoes=s.docs.map(d=>({id:d.id,...d.data()}));gotT=true;done()});
  db.collection("visitas").onSnapshot(s=>{srvVisitas=s.docs.map(d=>({id:d.id,...d.data()}));gotV=true;done()});
  puxar().then(()=>sync());
  setInterval(()=>{if(navigator.onLine)puxar()},60000);
  window.addEventListener("online",()=>puxar().then(()=>sync()));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&navigator.onLine)puxar().then(()=>sync())});
}
SB.auth.onAuthStateChange((ev,s)=>{
  if(ev==="SIGNED_IN"&&s?.user&&!iniciado)iniciar(s.user);
  if(ev==="SIGNED_OUT"&&iniciado&&!sessaoGuardada())location.reload();
});
(function(){
  const s=sessaoGuardada();
  if(s){iniciar(s.user);return}   /* abre sem sinal com a sessão guardada */
  telaLogin();
})();

/* Instalação como app e atualização */
if("serviceWorker" in navigator){
  navigator.serviceWorker.register("./sw.js").then(reg=>{
    reg.addEventListener("updatefound",()=>{const w=reg.installing;w&&w.addEventListener("statechange",()=>{if(w.state==="installed"&&navigator.serviceWorker.controller)toast("Nova versão baixada. Ela entra na próxima vez que o app abrir.")})});
  }).catch(e=>console.warn("SW",e));
}
if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
