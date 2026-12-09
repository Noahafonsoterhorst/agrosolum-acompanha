/* ===== Dados: espelho local (IndexedDB) + Supabase =====
   Substitui o banco do Claude. Tudo é lido do espelho local, então o app abre e funciona sem sinal.
   Gravações vão pela fila do app (sync) e, quando há sinal, para o Supabase. */
const CFG={url:"https://muopepheczipdhyaqggz.supabase.co",key:"sb_publishable_bMOxWKTQOXp5bdExJdXMwA_BOn6vuQm",authKey:"acomp-auth",bucket:"acomp-fotos"};
const SB=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:CFG.authKey,detectSessionInUrl:true}});
let USER=null;

const espelho=(()=>{
  let p=null;
  const open=()=>p||(p=new Promise(res=>{try{const r=indexedDB.open("acomp-espelho",1);
    r.onupgradeneeded=()=>{const s=r.result.createObjectStore("docs",{keyPath:"key"});s.createIndex("col","colecao")};
    r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch{res(null)}}));
  return{
    async all(col){const d=await open();if(!d)return[];return new Promise(res=>{try{const q=d.transaction("docs").objectStore("docs").index("col").getAll(col);q.onsuccess=()=>res((q.result||[]).filter(x=>!x.deleted));q.onerror=()=>res([])}catch{res([])}})},
    async put(rows){const d=await open();if(!d||!rows.length)return;await new Promise(res=>{try{const t=d.transaction("docs","readwrite");const s=t.objectStore("docs");for(const r of rows)s.put({colecao:r.colecao,id:r.id,dados:r.dados||{},deleted:!!r.deleted,updated_at:r.updated_at||null,key:r.colecao+"/"+r.id});t.oncomplete=t.onerror=()=>res()}catch{res()}})},
    async limpar(){const d=await open();if(!d)return;await new Promise(res=>{try{const t=d.transaction("docs","readwrite");t.objectStore("docs").clear();t.oncomplete=t.onerror=()=>res()}catch{res()}})}
  };
})();

const ouvintes={};
async function avisar(col){
  const rows=await espelho.all(col);
  const snap={size:rows.length,metadata:{fromCache:false},docs:rows.map(r=>({id:r.id,data:()=>r.dados}))};
  (ouvintes[col]||[]).forEach(f=>{try{f(snap)}catch(e){console.error(e)}});
}
function erroDb(e){
  const st=e?.status||e?.statusCode;const c=e?.code;
  if(c==="42501"||st===401||st===403||/row-level security|permission/i.test(e?.message||""))return {code:"permission_denied",message:e?.message};
  return {code:"rede",message:e?.message||String(e)};
}
let puxando=null;
const chavePuxada=()=>"aa:ultimaPuxada:"+(USER?.id||"");
function puxar(){
  if(!USER||!navigator.onLine)return Promise.resolve();
  if(puxando)return puxando;
  puxando=(async()=>{
    try{
      let desde=localStorage.getItem(chavePuxada())||"1970-01-01T00:00:00Z";const mudou=new Set();let mais=true;
      while(mais){
        const {data,error}=await SB.from("acomp_docs").select("colecao,id,dados,deleted,updated_at").gt("updated_at",desde).order("updated_at",{ascending:true}).limit(1000);
        if(error)throw error;
        if(data.length){await espelho.put(data);data.forEach(r=>mudou.add(r.colecao));desde=data[data.length-1].updated_at;try{localStorage.setItem(chavePuxada(),desde)}catch{}}
        mais=data.length===1000;
      }
      for(const c of mudou)await avisar(c);
      dbFailed=false;
    }catch(e){console.warn("Sincronização (baixar):",e)}
    finally{puxando=null}
  })();
  return puxando;
}
const dbLocal={collection(col){return{
  doc(id){return{
    async set(dados){
      const {error}=await SB.from("acomp_docs").upsert({owner:USER.id,colecao:col,id,dados,deleted:false},{onConflict:"owner,colecao,id"});
      if(error)throw erroDb(error);
      await espelho.put([{colecao:col,id,dados,deleted:false}]);avisar(col);
    },
    async delete(){
      const {error}=await SB.from("acomp_docs").update({deleted:true}).eq("colecao",col).eq("id",id);
      if(error)throw erroDb(error);
      await espelho.put([{colecao:col,id,dados:{},deleted:true}]);avisar(col);
    }
  }},
  onSnapshot(cb){(ouvintes[col]=ouvintes[col]||[]).push(cb);avisar(col);return()=>{}}
}}};
const fotosNuvem={
  async upload(blob){
    const nome=`${USER.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}.jpg`;
    const up=await SB.storage.from(CFG.bucket).upload(nome,blob,{contentType:blob.type||"image/jpeg",upsert:false});
    if(up.error)throw erroDb(up.error);
    const s=await SB.storage.from(CFG.bucket).createSignedUrl(nome,60*60*24*365*10);
    if(s.error)throw erroDb(s.error);
    return {id:nome,url:s.data.signedUrl};
  }
};
/* Sessão guardada no celular: permite abrir o app sem sinal depois do primeiro login. */
function sessaoGuardada(){try{const s=JSON.parse(localStorage.getItem(CFG.authKey)||"null");return s?.user?s:null}catch{return null}}
