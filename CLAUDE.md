# AgroSolum Acompanha — instruções para o Claude Code

App de acompanhamento de lavoura (soja, milho e feijão) por estádio fenológico, usado no campo pelo Rafael Terhorst, agrônomo e sócio da AgroSolum (agricultura de precisão, Formosa-GO). Ele é o único usuário. O app precisa abrir e funcionar **sem sinal**.

Responda sempre em **português**. Quando corrigir um erro, entregue só a versão final corrigida.

## Arquitetura em uma frase

Página estática instalável (PWA), publicada pelo GitHub Pages a partir da raiz da branch `main`. Os dados ficam primeiro no celular (IndexedDB) e sincronizam com o Supabase quando há sinal.

- **Endereço:** https://noahafonsoterhorst.github.io/agrosolum-acompanha/
- **Repositório:** `Noahafonsoterhorst/agrosolum-acompanha` (público, porque o Pages gratuito exige)
- **Supabase:** projeto `muopepheczipdhyaqggz` ("rafael_terhorst@hotmail.com's Project"), região `sa-east-1`, organização AGROSOLUM (plano gratuito)

## Arquivos

| Caminho | O que é |
| --- | --- |
| `index.html` | **O app inteiro** (HTML, CSS e JS em um arquivo). É a fonte: edite aqui. |
| `painel.html` | **Painel do produtor** (somente leitura, login próprio). Página separada, mesma identidade visual. |
| `icons/logo-agrosolum.png` | Logomarca usada no painel. |
| `sw.js` | Service worker **gerado** por `_fonte/publicar.py`. Não edite à mão. |
| `_fonte/sw.template.js` | Modelo do service worker (estratégias de cache). |
| `_fonte/publicar.py` | Calcula a versão do cache pelo conteúdo e gera `sw.js`. |
| `manifest.webmanifest`, `icons/` | Instalação na tela inicial. |
| `vendor/supabase.js` | supabase-js 2.49.4 (UMD), guardado no repositório para funcionar offline. |
| `agrofit.json` | Base do Agrofit/MAPA filtrada para soja, milho e feijão (~1 MB). |
| `_fonte/agrofit/build_agrofit.py` | Regera `agrofit.json` a partir do CSV oficial do MAPA. |
| `_fonte/supabase/*.sql` | Migrações do banco, em ordem numérica. |
| `_fonte/teste/teste.js` | Teste de ponta a ponta com Playwright e Supabase simulado. |
| `_fonte/teste/teste_pano.js` | Teste do pano único e das doenças separadas (soja). |
| `_fonte/teste/teste_painel.js` | Teste do painel do cliente (mesmo servidor, Supabase simulado). |

## Como alterar e publicar

1. Edite `index.html`.
2. Confira a sintaxe do script:
   `sed -n '/<script>/,/<\/script>/p' index.html | sed '1d;$d' > /tmp/app.js && node --check /tmp/app.js`
   (o primeiro `<script src=vendor/supabase.js>` é ignorado por esse comando; o bloco testado é o principal).
3. Rode o teste (ver abaixo).
4. `python3 _fonte/publicar.py` (obrigatório: sem isso os celulares continuam com a versão antiga guardada).
5. Commit e push na `main`. O Pages publica em 1 a 2 minutos. O celular baixa a versão nova na próxima abertura com sinal e mostra o aviso "Nova versão baixada".

O ambiente do Claude **não alcança** `*.supabase.co` nem `github.io` pela rede. Para o banco, use as ferramentas MCP do Supabase; para conferir a publicação, peça ao Rafael.

## Teste

```bash
python3 -m http.server 8765 &        # na raiz do repositório
NODE_PATH=$(npm root -g) node _fonte/teste/teste.js
NODE_PATH=$(npm root -g) node _fonte/teste/teste_painel.js   # ao mexer no painel ou na tela Clientes
```

O Playwright e o Chromium já estão instalados no computador do Rafael (`npm i -g playwright`, `npx playwright install chromium`).

O teste faz login, cadastra um talhão, corta o sinal, reabre o app, registra uma visita sem sinal, reabre de novo e devolve o sinal. O resultado esperado é a visita no banco simulado, "Tudo enviado" e `erros: []`. Ao mudar a sincronização, o login ou o service worker, rode sempre.

## Dados

### No celular
- **Espelho do servidor:** IndexedDB `acomp-espelho`, store `docs` (chave `colecao/id`). É a fonte de leitura de tudo; por isso o app abre sem sinal.
- **Fila de envio:** IndexedDB `agrosolum-acompanha` (versão 2), stores `fila` (registros pendentes, com fotos como Blob) e `cache` (cópia do `agrofit.json`).
- **Conveniências** em `localStorage` com prefixo `aa:` (rota do dia, técnico, última sincronização). São apagadas ao sair da conta.
- **Sessão do Supabase** em `localStorage["acomp-auth"]`. Se existir, o app inicia direto, mesmo sem sinal.

### Camada de dados (`index.html`, bloco "Dados: espelho local + Supabase")
- `dbLocal.collection(c).doc(id).set(dados)` faz upsert em `acomp_docs` e atualiza o espelho.
- `.delete()` marca `deleted = true` (exclusão lógica; não existe política de DELETE).
- `onSnapshot(cb)` entrega o conteúdo do espelho na hora e depois de cada `puxar()`.
- `puxar()` baixa o que mudou desde a última vez (`updated_at > última`, de 1000 em 1000). Roda na abertura, ao voltar o sinal, ao voltar para o app e a cada 60 s.
- `sync()` (da fila) envia os pendentes em ordem e para no primeiro erro de rede. Visitas sobem as fotos primeiro para o bucket.
- A interface usa `allTalhoes()`, `allVisitas()` e `allApl()`, que juntam o servidor com a fila, para mostrar o que ainda não foi enviado.

### Painel do cliente
- `painel.html`: login (mesma chave de sessão `acomp-auth` do app), lista de talhões com situação, estádio e próxima visita; detalhe com visitas (itens, observações, recomendações, fotos) e aplicações. Guarda a última consulta em `localStorage["acomp-painel:…"]` e abre sem sinal. `painel.html?ver=Produtor` é a prévia do agrônomo. **Mapa da fazenda** (`mapaHTML()`): acima da lista e dentro do talhão (destacado), talhões com perímetro pintados pela situação, borda tracejada = visita atrasada, botões para trocar de fazenda; tocar abre o talhão. Sem perímetro nos dados, o mapa não aparece.
- No app: cartão "Painel do cliente" no fim de Talhões abre a tela `clientes` (precisa de sinal). Liga e-mail a produtor, copia o convite (link + e-mail; a senha o Rafael passa à parte), abre a prévia e remove acesso.
- O service worker guarda `index.html` e `painel.html` em chaves separadas: uma tela nunca substitui a outra na cópia sem sinal.

### Telas e recursos de campo (em `index.html`)
- **Filtro e ordenação em Talhões:** filtro por produtor e fazenda (`aa:filtro`, também na montagem da rota; marcações fora do filtro continuam na rota) e "Ordenar por" (`aa:ordem`, objeto `ORDENS`).
- **Mais perto de mim** (ordem `perto`): pega o GPS do celular (funciona sem sinal), guarda em `aa:pos` e mede a distância até a borda do perímetro de cada talhão (`distTalhao()`; 0 = "Você está dentro"). Talhões sem perímetro vão para o fim. O botão "Atualizar" pede posição nova; ao escolher a ordem, só pede GPS se a posição tiver mais de 5 min.
- **Próxima visita:** `dueInfo()`. Sem visita e semeadura há 7 dias ou mais = "primeira visita pendente", com vencimento em semeadura + 7 dias.
- **Amostras do pano-de-batida:** itens com limite numérico e método "pano" (`ehPano()`) mostram um campo por pano; ao preencher o último aparece outro. Os valores ficam em `resultado` separados por "; " (ex.: `1; 2; 0,5`) e `media` é a média deles. Os relatórios e o painel mostram "média X em N amostras" (`medTxt()`).
- **Pano único e doenças separadas (só soja):** `itensFor()` troca os itens de pano e de doença do protocolo `P` pelos de `pragasPano()` (V4 a R6) e `DOENCAS_FASE`. Pano: contadores − e + por praga (`vPanoUnico()`), estado em `draft.panos` `{n, cur, na, v}`; `syncPanos()` leva para `draft.itens`, completando com 0 as pragas não marcadas (o valor N de cada praga é o pano N e o ponto N). Pano aberto e não tocado não conta; marcar o GPS conta. Doenças (`vDoencas()`): Não vi (`"0"`, Verde), Pouco (Amarelo), Muito (Vermelho), N/A; ferrugem com qualquer presença é Vermelho. Lagartas pequenas, tripes e pragas acrescentadas não têm nível: a média é gravada sem cor. Percevejos só têm nível de R3 a R6. Visita antiga (sem `pano`/`doenca` nos itens) é editada no formulário antigo (`draft.legado`). `serieNome()` mantém os percevejos antigos no mesmo gráfico. Milho e feijão seguem como antes.
- **Zero padrão:** ao salvar, itens de Pragas e Doenças sem valor e sem escolha manual são gravados como `resultado "0"`, `media 0` (se houver limite) e `Verde` (`zeroPadrao()`). Tocar em N/A mantém o item não avaliado; na edição, um N/A já gravado continua N/A. As 24 visitas de 15 e 16/12/2026 (anteriores à regra) foram convertidas no banco da mesma forma; os itens convertidos têm `zeroAuto: true`. O selo do talhão mostra "visitada" (não "sem visita") quando há visita sem item avaliado.
- **Fotos da visita:** botão "Tirar foto" (`capture="environment"`, câmera direta) e "Da galeria"; o × remove a foto do rascunho.
- **Aplicação:** "+ Adicionar outro produto à calda" guarda o produto em `aplDraft.itens`; ao salvar, cada produto vira um registro (ver formato de `aplicacoes`).
- **Editar visita:** botão "Editar visita" no relatório da visita (`draftEditar()`). Salva com o mesmo id (substitui), mantém `criado` e grava `editado`. Fotos já enviadas ficam em `draft.fotosOld` e podem ser removidas; visita ainda na fila tem a entrada antiga removida e as fotos não enviadas passam ao rascunho. Talhão travado na edição.
- **GPS de cada pano:** botão "📍 GPS" embaixo de cada pano; o pano N grava `pontos[N]` (a lista pode ter `null` nos panos sem local). O croqui do talhão e o PDF colorem cada ponto pela contagem do pano (reboleiras).
- **Mapa** (tela `mapa`, `vMapa()`): contornos de todos os talhões do filtro, pintados pela situação da última visita; borda vermelha tracejada = visita vencida; número = ordem na rota do dia; ponto azul = posição do GPS. Tocar num talhão mostra o cartão e "Como chegar" (link do Google Maps para o centro do talhão; precisa de sinal só para traçar a rota).
- **PDF** (`imprimir()`, `pdfVisitaHTML()`, `pdfDiaHTML()`): botão "Gerar PDF" no relatório da visita e no relatório do dia. Monta `#print` com logo, tabela, croqui, gráfico de evolução, aplicações, recomendações e fotos, e chama `window.print()` ("Salvar como PDF"). Funciona sem sinal (fotos já enviadas precisam de sinal para aparecer).
- **Semeadura em lote** (tela `lote`, `vLote()`): data de semeadura e cultivar de vários talhões de uma vez, com "Preencher vazios"; só os alterados vão para a fila.
- **Resumo da semana** (tela `semana`, `vSemana()`): últimos 7 dias — visitas feitas, vencidas e a vencer, situação, pragas e doenças subindo (última visita maior que a anterior e a 50% ou mais do nível) e aplicações.
- **Restaurar backup** (`restaurarBackup()`, botão no cartão Cópia de segurança): com sinal, puxa o servidor antes; só acrescenta pela fila o que não existe no celular nem no servidor (excluídos não voltam) e pendentes mais novos que a versão local, com as fotos não enviadas.
- **Calculadoras na visita** (`calcHTML()`, `calcConta()`): "Calcular produtividade" nos itens de Produtividade (soja/feijão: plantas/m × vagens/planta × grãos/vagem; milho: espigas/m × fileiras × grãos/fileira; com espaçamento e PMS → sc/ha, média dos pontos, sem desconto de perdas) e "Calcular estande" nos itens "Plantas/m…" (plantas contadas ÷ metros → plantas/m, mil plantas/ha e % do planejado). O resumo vai para `resultado`; os pontos ficam em `itens[].calc`. Espaçamento, PMS e planejado são lembrados por talhão (`aa:esp:`, `aa:pms:`, `aa:plan:`).
- **Foto com local:** foto tirada pela câmera recebe o GPS (`x,y,prec` dentro de `fotos[]`; na fila, `q.geo[]`). Foto da galeria fica sem local. Ao salvar a visita, cada foto nova recebe um **carimbo** na imagem (`carimbar()`): faixa com data e hora, coordenadas ±precisão (ou "Sem local"), produtor · fazenda · talhão e "AgroSolum". A data/hora fica também em `fotos[].quando` (ISO; na galeria, a data do arquivo). Fotos já carimbadas (vindas da fila na edição) não são carimbadas de novo. O relatório da visita mostra as fotos no croqui (quadrados azuis F1, F2…) e "Comparar com a visita de…": fotos da visita anterior com fotos a até 80 m lado a lado.
- **Relatório do dia** (tela `dia`, `vDia()`/`diaText()`): visitas de uma data (padrão hoje), por produtor e fazenda, com filtro de produtor para mandar a cada um. Mostra só itens amarelos e vermelhos, recomendações, próxima visita e as aplicações do dia. Lê do celular, funciona sem sinal. Entra pela Rota do dia e pelo relatório da visita.

### Backup (bloco "Cópia de segurança" em `index.html`)
- Cartão no fim da tela Talhões (`cardBackup()`), visível quando há talhão. O botão fica destacado se a última cópia tem 7 dias ou mais (`aa:ultimoBackup`).
- `exportarBackup()` lê só do celular (espelho + fila), então funciona sem sinal. No celular abre o compartilhamento (`navigator.share`); sem ele, baixa o arquivo.
- Arquivo `agrosolum-backup-AAAA-MM-DD.json`, formato 1: `{app, formato, gerado, usuario, resumo, colecoes:{talhoes,visitas,aplicacoes,referencias:[{id,...dados,_atualizado}]}, pendentes:[{tipo,id,criado,dados,fotosNaoEnviadas:[dataURL]}]}`. Fotos já enviadas ficam só como link assinado dentro de `dados.fotos`.
- Se mudar a estrutura do arquivo, suba `formato`.

### No Supabase (`_fonte/supabase/001_acompanha.sql`)
- `public.acomp_docs(owner uuid, colecao text, id text, dados jsonb, deleted bool, updated_at timestamptz)`, chave `(owner, colecao, id)`.
  - Coleções permitidas: `talhoes`, `visitas`, `aplicacoes`, `referencias`.
  - `updated_at` é preenchido por gatilho com `clock_timestamp()`.
- **RLS:** cada linha pertence a `auth.uid()`, e o e-mail precisa estar em `acomp_priv.permitidos`. Hoje estão liberados `rafaelrosaterhorst02@gmail.com` e `rafael_terhorst@hotmail.com`.
- **Painel do cliente** (`_fonte/supabase/002_painel_cliente.sql`):
  - `acomp_priv.clientes(owner, email, produtor)`: o e-mail do cliente vê os talhões cujo `produtor` bate com o nome (sem diferença de maiúsculas e espaços: `acomp_priv.norm`). Sem políticas: só as funções leem.
  - Funções (SECURITY DEFINER, conferem a permissão por dentro; o aviso do `get_advisors` sobre elas é esperado): `acomp_clientes_listar()`, `acomp_cliente_salvar(email, produtor)`, `acomp_cliente_remover(email, produtor)` só para quem está em `permitidos`; `acomp_painel(p_produtor default null)` devolve `{gerado, produtores, talhoes, visitas, aplicacoes}` do cliente logado, com `perimetro` dos talhões (desde `003_painel_mapa.sql`) e sem `pontos` das visitas. Com `p_produtor`, só o agrônomo: é a prévia.
  - O cliente **não** lê `acomp_docs` (RLS exige `permitidos`). Fotos aparecem pelo link assinado já guardado na visita.
  - O login do cliente é criado pelo Rafael no painel do Supabase (Authentication › Users › Add user, Auto Confirm). O envio de e-mail gratuito do Supabase não chega a clientes, por isso não há "criar conta" nem link mágico no painel.
- **Fotos:** bucket privado `acomp-fotos`, uma pasta por usuário (`<uid>/arquivo.jpg`), com link assinado de 10 anos guardado no registro.
- **Não mexa** em `public.membros`, `public.arquivos` nem `public.webhook_eventos`: são de outro sistema do mesmo projeto.
- Mudança no banco vira um arquivo novo em `_fonte/supabase/` (ex.: `002_...sql`), aplicado com `apply_migration`. Depois rode `get_advisors` (security).
- O plano gratuito hiberna o projeto sem uso. O SQL pelo MCP dá timeout até alguém abrir o painel do Supabase ou o app fazer uma requisição. Peça ao Rafael para abrir o projeto no painel.

### Formatos dos registros (campo `dados`)
- **talhoes:** `produtor, fazenda, nome, area, cultura (Soja|Milho|Feijão), safra, cultivar, semeadura (AAAA-MM-DD), tecnologia, sistema (Sequeiro|Pivô), perimetro (JSON em texto: {nome, rings:[[[lon,lat],...]]}), fechamento, criado, atualizado`
- **visitas:** `talhaoId, data, estadio, tecnico, chuva, itens[{pilar,item,nivel,resultado,media,situacao,obs,calc?,pano?,doenca?,extra?}], recomendacoes, proxima, fotos[{id,url,x?,y?,prec?,quando?}], pontos[{x:lon,y:lat,prec?}], cultura, criado, editado?`
- **aplicacoes:** `talhaoId, data, tipo, alvo, alvoCient, produto, registro, ingrediente, tox, amb, dose, unidade, grupo, grupoAuto, volume, vento, temp, ur, receituario, obs, semRegistro, estadio, cultura, calda?, caldaN?, criado`
  - Um registro por produto. Uma calda com vários produtos vira vários registros com o mesmo `calda` (`c-…`) e `caldaN` = número de produtos; volume, clima, receituário e observação se repetem em todos. Registro sem `calda` é aplicação de um produto só.
  - A rotação (`rotacao()`) junta os grupos dos registros da mesma calda e conta a calda como uma aplicação.
- **referencias:** id = chave da ficha; `{url, fonte, assetId}` (foto de referência por praga ou doença)

## Regras técnicas (não invente números)

- **Protocolo por estádio:** constante `P` em `index.html`, com escalas Fehr & Caviness (soja), Ritchie & Hanway (milho) e CIAT (feijão). Cada item é `[pilar, item, método, nível, limite numérico opcional]`. O limite alimenta a cor sugerida: verde abaixo de 50% do nível, amarelo de 50% a 100%, vermelho no nível.
- **Origem dos níveis de ação:**
  - MIP-Soja da Embrapa (folder 2023): lagartas, percevejos, tamanduá, broca-das-axilas.
  - MIP-Feijão da Embrapa Arroz e Feijão.
  - Embrapa Milho e Sorgo: lagarta-do-cartucho a 20% de plantas raspadas. A cigarrinha não tem nível oficial; o gatilho é a presença em VE–V8.
  - Qualquer número novo precisa vir de publicação citável (Embrapa, IAC, universidade) e ser mostrado com a fonte ao Rafael.
- **Frequência de visitas:** 7 dias em qualquer fase e cultura (`INTERVALO` em `index.html`; `intervalo()` também em `painel.html`). Decisão do Rafael em dez/2026; antes era 7 dias nas fases críticas e 12 no restante. A primeira visita fica pendente a partir de semeadura + 7 dias. "A vencer" significa até 3 dias.
- **Calendário Goiás 2026/27:**
  - Soja: vazio sanitário de 27/jun a 24/set; semeadura de 25/set a 2/jan.
  - Feijão: vazio sanitário de 20/set a 20/out; semeadura de 21/out a 30/jun.
- **Agrofit:**
  - O produto precisa ter registro para a cultura e o alvo. A dose vem da bula e **não** está no Agrofit.
  - Os grupos IRAC/FRAC/HRAC são sugeridos pelo ingrediente ativo e sempre marcados "confira na bula".
- **Rotação:**
  - O app avisa na 3ª aplicação seguida do mesmo grupo no talhão.
  - Avisa também quando um fungicida para ferrugem não tem multissítio (grupo FRAC M).
- **Não recomende** produto nem dose por conta própria no app ou nos textos. A decisão e o receituário são do agrônomo responsável.

## Atualizar a base do Agrofit

1. O Rafael baixa `agrofitprodutosformulados.csv` em dados.agricultura.gov.br (o link está no topo do script) e o arquivo fica na pasta Downloads do computador dele. Pelo app do Claude dá para pedir acesso à pasta e copiar o arquivo.
2. `python3 -I _fonte/agrofit/build_agrofit.py CAMINHO/agrofitprodutosformulados.csv agrofit.json`
3. Se a saída listar ativos sem grupo sugerido, amplie os dicionários `IRAC`, `FRAC` e `HRAC` do script e rode de novo.
4. `python3 _fonte/publicar.py`, commit e push.

## Fora do escopo desta versão (ideias combinadas)

- Curva de satélite (NDVI/NDRE): continua no Claude, pela ClaudIA Geo, que não tem acesso externo.
- Empacotar para a Play Store.

## Cuidados

- O app tem que continuar abrindo sem sinal. Qualquer recurso novo deve ler do espelho local e gravar pela fila.
- Não adicione bibliotecas carregadas de CDN em tempo de execução, porque falham offline. Guarde em `vendor/` e inclua em `_fonte/publicar.py` e no `APP` do `_fonte/sw.template.js`.
- Não coloque segredos no repositório. A chave publicável do Supabase pode ficar no código; a segurança vem do RLS e da lista de e-mails.
- Commits terminam com a linha de coautoria que a sessão indicar.
