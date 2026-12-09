# AgroSolum Acompanha

App de acompanhamento de lavoura (soja, milho e feijão) por estádio, com MIP, fichas de identificação, Agrofit, aplicações e relatório para WhatsApp. Instalável no celular e funciona sem sinal.

- App publicado pelo GitHub Pages a partir da raiz da branch `main`.
- Dados no Supabase (tabela `acomp_docs`, acesso por login e lista de e-mails autorizados).
- `index.html` é o app inteiro; `_fonte/` tem o publicador da versão (`publicar.py`), o modelo do service worker, o SQL do banco, o teste e o gerador da base do Agrofit.
- Instruções completas para manutenção: `CLAUDE.md`.

Base de defensivos: Agrofit/MAPA, produtos formulados (dados abertos, CC-BY).
